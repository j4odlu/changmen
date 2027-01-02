import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ snapshot: { existing: [], players: [] }, prepared: null }));
const account = vi.hoisted(() => Object.fromEntries(["createTagPlatform", "listTagPlatforms", "updatePlayerBalance", "getPlayer", "deletePlayer", "listMoneyLogs", "getMoneyLog", "saveMoneyLog", "deleteMoneyLog", "saveUserLog"].map(n => [n, vi.fn()])));
const db = vi.hoisted(() => ({ loadAccountsForUser: vi.fn(), listProfileRows: vi.fn(), saveAccountsTransactionForUser: vi.fn(), mutateAccountsForUser: vi.fn() }));
const host = vi.hoisted(() => ({ removeAccountForUser: vi.fn(), isUserSettingKey: vi.fn(), setUserSetting: vi.fn(), getUserSetting: vi.fn(), getAccountsForUser: vi.fn() }));
const orders = vi.hoisted(() => ({ listByPlayer: vi.fn(), saveOrder: vi.fn(), listUserProfitRank: vi.fn(), listByDatePage: vi.fn(), saveOrderBind: vi.fn(), rebindOrderLink: vi.fn(), scrubClientOrder: vi.fn(), toDateKey: vi.fn() }));
const ports = vi.hoisted(() => ({ owned: vi.fn(), monitor: vi.fn(), observation: vi.fn(), parents: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchOrdersByPlayerOrderIdsStrict: ports.parents, fetchPlayersByIds() { throw Error("Unexpected ownership query"); } }));
vi.mock("./account_store.js", () => account);
vi.mock("../db/store.js", () => db);
vi.mock("../esport-api/store.js", () => ({ default: host }));
vi.mock("./order_store.js", () => ({ ...orders, toClientOrder: row => ({ OrderID: row.order_id, PmSide: row.raw.pmSide }) }));
vi.mock("./ray_monitor_orders.js", () => ({ listRayMonitorOrders: ports.monitor }));
vi.mock("./player_ownership.js", async original => ({ ...await original(), assertPlayerOwnedByUser: ports.owned }));
vi.mock("../admin_tools/order_observation.js", () => ({ saveObservationBatch: ports.observation }));
vi.mock("./user_presence.js", () => ({ resolvePresenceState: () => ({ isOnline: 1, lastActiveAt: 1 }) }));
import * as service from "./account_service.js";
const player = fields => ({ id: 7, ownerUserId: "u", provider: "OB", totalBalance: 12, ...fields });
const snapshot = (existing = [{ accountId: 7, provider: "OB", token: "123456789", venueAccountName: "name" }], players = [player()]) => { state.snapshot = { existing, players }; };
beforeEach(() => {
  for (const fn of [...Object.values(account), ...Object.values(db), ...Object.values(host), ...Object.values(orders), ...Object.values(ports)]) fn.mockReset();
  snapshot(); state.prepared = null;
  db.saveAccountsTransactionForUser.mockImplementation(async (_u, _ids, prepare) => { state.prepared = await prepare(state.snapshot); return state.prepared; });
  db.mutateAccountsForUser.mockImplementation(async (_u, _ids, transform) => { state.prepared = await transform(state.snapshot); return state.prepared; });
  db.listProfileRows.mockReturnValue([]); host.getAccountsForUser.mockReturnValue([]); host.isUserSettingKey.mockImplementation(key => key === "USERCONFIG" || key === "PROXY");
  account.listMoneyLogs.mockResolvedValue({ data: [] }); account.updatePlayerBalance.mockResolvedValue({ total: 12 });
  ports.owned.mockResolvedValue({ ok: true, player: player() }); ports.monitor.mockResolvedValue([]); ports.observation.mockResolvedValue(null);
  orders.listByPlayer.mockResolvedValue([]); orders.scrubClientOrder.mockImplementation(row => row); orders.saveOrder.mockResolvedValue(true); orders.toDateKey.mockReturnValue("day");
});
describe("client account service business boundaries", () => {
  it("records an explicit manual deletion reason when no custom description is supplied", async () => {
    account.deletePlayer.mockResolvedValue(true);
    await service.handleDeletePlayer({ playerId: 7 }, "u");
    expect(account.deletePlayer).toHaveBeenCalledWith(7, "正常删除", "u");
  });
  it("removes only successfully saved new loss accounts from the active cache", async () => {
    account.saveMoneyLog.mockResolvedValueOnce({ ID: 9, accountDeleted: true });
    expect((await service.handleSaveMoneyLog({ playerId: 7, type: "Lose", money: 80, deleteAccountAfterSave: true }, "u")).ok).toBe(true);
    expect(host.removeAccountForUser).toHaveBeenCalledWith("u", 7);
    host.removeAccountForUser.mockClear();
    account.saveMoneyLog.mockResolvedValue({ ID: 9 });
    account.getMoneyLog.mockResolvedValue({ ID: 9, PlayerID: 7, Type: "Lose" });
    await service.handleSaveMoneyLog({ playerId: 7, logId: 9, type: "Lose", money: 80 }, "u");
    await service.handleSaveMoneyLog({ playerId: 7, type: "Lose", money: 80 }, "u");
    await service.handleSaveMoneyLog({ playerId: 7, type: "Recharge" }, "u");
    account.saveMoneyLog.mockRejectedValueOnce(Error("rollback"));
    expect((await service.handleSaveMoneyLog({ playerId: 7, type: "Lose", money: 80, deleteAccountAfterSave: true }, "u")).ok).toBe(false);
    expect(host.removeAccountForUser).not.toHaveBeenCalled();
  });
  it.each([undefined, "abc", "12abc", "", 0, -1, Infinity, NaN, true])("rejects invalid loss money %j without saving or deleting", async (money) => {
    expect((await service.handleSaveMoneyLog({ playerId: 7, type: "Lose", money, deleteAccountAfterSave: true }, "u")).ok).toBe(false);
    expect(account.saveMoneyLog).not.toHaveBeenCalled(); expect(host.removeAccountForUser).not.toHaveBeenCalled();
  });
  it("rejects deletion flags for funding and historical loss edits", async () => {
    expect((await service.handleSaveMoneyLog({ playerId: 7, type: "Recharge", money: 80, deleteAccountAfterSave: "true" }, "u")).ok).toBe(false);
    account.getMoneyLog.mockResolvedValue({ ID: 9, PlayerID: 7, Type: "Lose" });
    expect((await service.handleSaveMoneyLog({ playerId: 7, logId: 9, type: "Lose", money: 80, deleteAccountAfterSave: true }, "u")).ok).toBe(false);
    expect(account.saveMoneyLog).not.toHaveBeenCalled();
  });
  it("validates create aliases and login before calling account storage", async () => {
    expect(await service.handleCreateTagPlatform({ platform: "P", venueId: " m " }, "")).toEqual({ ok: false, msg: "请先登录" });
    expect(await service.handleCreateTagPlatform({ platform: "P", venueId: "m" }, "u")).toEqual({ ok: false, msg: "provider 与 venueMemberId 必填" }); expect(account.createTagPlatform).not.toHaveBeenCalled();
  });
  it("reloads accounts only after create succeeds and preserves reload error responses", async () => {
    const created = {}; account.createTagPlatform.mockResolvedValue(created); expect(await service.handleCreateTagPlatform({ platformName: "P", playerName: "n", provider: " OB ", venueId: " m " }, "u")).toEqual({ ok: true, info: created }); expect(account.createTagPlatform).toHaveBeenCalledWith("P", "n", "u", { provider: "OB", venueMemberId: "m" }); expect(db.loadAccountsForUser).toHaveBeenCalledWith("u"); db.loadAccountsForUser.mockRejectedValue(Error("reload")); expect(await service.handleCreateTagPlatform({ platform: "P", playerName: "n" }, "u")).toEqual({ ok: false, msg: "reload" });
  });
  it("keeps PF identity protection and ownership before balance writes", async () => {
    const denied = { ok: false, msg: "not owned" }; ports.owned.mockResolvedValueOnce(denied); expect(await service.handleUpdateBalance({ playerId: 7, balance: 9 }, "u")).toBe(denied); ports.owned.mockResolvedValueOnce({ ok: true, player: player({ provider: "PredictFun" }) }); expect((await service.handleUpdateBalance({ playerId: 7, balance: 9 }, "u")).ok).toBe(false); expect(account.updatePlayerBalance).not.toHaveBeenCalled();
  });
  it("rejects non-finite balances while preserving numeric strings and the no-user lookup path", async () => {
    expect((await service.handleUpdateBalance({ playerId: "7", balance: Infinity }, "u")).ok).toBe(false);
    expect(account.updatePlayerBalance).not.toHaveBeenCalled();
    account.getPlayer.mockResolvedValue({ id: 7 });
    await service.handleUpdateBalance({ playerId: 7, balance: "9" }, "");
    expect(ports.owned).not.toHaveBeenCalled();
    expect(account.getPlayer).toHaveBeenCalledWith(7);
    expect(account.updatePlayerBalance).toHaveBeenCalledWith(7, 9, "");
  });
  it("soft deletes only the owned account and retains financial history", async () => {
    account.deletePlayer.mockResolvedValue(true);
    expect(await service.handleDeletePlayer({ playerId: 7, description: "retire" }, "u")).toEqual({ ok: true, info: true });
    expect(account.deletePlayer).toHaveBeenCalledWith(7, "retire", "u");
    expect(host.removeAccountForUser).toHaveBeenCalledWith("u", 7);
    expect(account.deleteMoneyLog).not.toHaveBeenCalled();
    host.removeAccountForUser.mockClear();
    const denied = { ok: false, msg: "not owned" };
    ports.owned.mockResolvedValueOnce(denied);
    expect(await service.handleDeletePlayer({ playerId: 7 }, "other")).toBe(denied);
    expect(host.removeAccountForUser).not.toHaveBeenCalled();
    expect(account.deletePlayer).toHaveBeenCalledTimes(1);
  });
  it("retains the active cache and financial history when soft deletion fails", async () => {
    account.deletePlayer.mockResolvedValueOnce(false);
    expect(await service.handleDeletePlayer({ playerId: 7 }, "u")).toEqual({ ok: false, msg: "player 不存在" });
    expect(host.removeAccountForUser).not.toHaveBeenCalled();
    const failure = new Error("database unavailable");
    account.deletePlayer.mockRejectedValueOnce(failure);
    await expect(service.handleDeletePlayer({ playerId: 7 }, "u")).rejects.toBe(failure);
    expect(host.removeAccountForUser).not.toHaveBeenCalled();
    expect(account.deleteMoneyLog).not.toHaveBeenCalled();
  });
  it("checks ownership before money log listing and saving, retaining casing aliases", async () => {
    await service.handleGetMoneyLogs({ playerId: 7, pageIndex: -1, pageSize: "2.5" }, "u"); expect(account.listMoneyLogs).toHaveBeenCalledWith(7, -1, 2.5, "u"); const body = { PlayerID: 7 }; account.saveMoneyLog.mockResolvedValue({ ID: 1 }); await service.handleSaveMoneyLog(body, "u"); expect(account.saveMoneyLog).toHaveBeenCalledWith(body, "u");
  });
  it("rejects non-string and unknown money types before they can bypass loss policies", async () => {
    for (const type of [["Lose"], { type: "Lose" }, "lose", "Other", 0]) {
      for (const field of ["type", "Type"]) {
        expect(await service.handleSaveMoneyLog({ playerId: 7, [field]: type }, "u")).toEqual({ ok: false, msg: "资金记录类型无效" });
      }
    }
    expect(account.saveMoneyLog).not.toHaveBeenCalled();
  });
  it("keeps loss and funding categories separate when editing through the API", async () => {
    account.saveMoneyLog.mockResolvedValue({ ID: 9 });
    for (const [previous, type] of [["Lose", "Recharge"], ["Lose", "Withdraw"], ["Recharge", "Lose"], ["Withdraw", "Lose"]]) {
      account.getMoneyLog.mockResolvedValue({ ID: 9, PlayerID: 7, Type: previous });
      expect(await service.handleSaveMoneyLog({ playerId: 7, logId: 9, type }, "u")).toEqual({ ok: false, msg: "被黑记录与充提记录不能互相转换" });
    }
    expect(account.saveMoneyLog).not.toHaveBeenCalled();
  });
  it("keeps RAY recovery's exact boolean flag and bypass of ordinary history", async () => {
    const ids = [" original "]; expect(await service.handleGetPlayerOrder({ playerId: 7, rayMonitorOnly: true, orderIds: ids }, "u")).toEqual({ ok: true, info: { logs: [], orders: [] } }); expect(ports.monitor).toHaveBeenCalledWith(7, "u", ids); expect(account.listMoneyLogs).not.toHaveBeenCalled(); expect(orders.listByPlayer).not.toHaveBeenCalled();
  });
  it.each([true, false])("recovers only requested PM parent buys for an owned account across dates (form=%s)", async form => {
    const buy = "0x" + "a".repeat(64), sell = "0x" + "b".repeat(64);
    const body = { playerId: form ? "7" : 7, pmSellParentIds: form ? JSON.stringify([buy, buy, sell]) : [buy, buy, sell] };
    ports.owned.mockResolvedValue({ ok: true, player: player({ provider: "Polymarket" }) });
    const original = { provider: "Polymarket", order_id: buy, player_id: 7, user_id: "u", raw: { pmSide: "buy" } };
    ports.parents.mockResolvedValue([original, { ...original, player_id: 8 }, { ...original, user_id: "another" }, { ...original, provider: "RAY" },
      { ...original, order_id: "other" }, { ...original, order_id: sell, raw: { pmSide: "sell" } }]);
    expect(await service.handleGetPlayerOrder(body, "u")).toEqual({ ok: true, info: {
      logs: [], orders: [{ OrderID: buy, PmSide: "buy" }],
    } });
    expect(ports.parents).toHaveBeenCalledExactlyOnceWith(7, "u", [buy, sell]);
    expect(account.listMoneyLogs).not.toHaveBeenCalled();
    expect(orders.listByPlayer).not.toHaveBeenCalled();
    ports.parents.mockRejectedValueOnce(Error("DB unavailable"));
    expect((await service.handleGetPlayerOrder(body, "u")).ok).toBe(false);
  });
  it("never expands an invalid or unauthorized PM parent lookup into an account history read", async () => {
    const id = "0x" + "a".repeat(64);
    const body = { playerId: 7, pmSellParentIds: [id] };
    ports.owned.mockResolvedValueOnce({ ok: false, msg: "denied" });
    expect((await service.handleGetPlayerOrder(body, "other")).ok).toBe(false);
    expect((await service.handleGetPlayerOrder(body, "u")).ok).toBe(false);
    ports.owned.mockResolvedValue({ ok: true, player: player({ provider: "Polymarket" }) });
    for (const pmSellParentIds of [[], null, id, ["*"], [id, ""], Array(1001).fill(id)])
      expect((await service.handleGetPlayerOrder({ playerId: 7, pmSellParentIds }, "u")).ok).toBe(false);
    expect(ports.parents).not.toHaveBeenCalled();
    expect(orders.listByPlayer).not.toHaveBeenCalled();
  });
  it("converts only RAY recovery errors into the existing error response", async () => {
    ports.monitor.mockRejectedValueOnce(Error("strict read")); expect(await service.handleGetPlayerOrder({ playerId: 7, rayMonitorOnly: true }, "u")).toEqual({ ok: false, msg: "strict read" }); ports.monitor.mockRejectedValueOnce("failure"); expect(await service.handleGetPlayerOrder({ playerId: 7, rayMonitorOnly: true }, "u")).toEqual({ ok: false, msg: "RAY 监控恢复失败" });
  });
  it("retains exact includeLogs false forms and sinceCreateAt validation", async () => {
    for (const flag of [false, 0, "0"]) await service.handleGetPlayerOrder({ playerId: 7, includeLogs: flag, sinceCreateAt: "9" }, "u"); expect(account.listMoneyLogs).not.toHaveBeenCalled(); expect(orders.listByPlayer).toHaveBeenCalledWith(7, "u", { sinceCreateAt: 9 }); await service.handleGetPlayerOrder({ playerId: 7, includeLogs: "false", sinceCreateAt: Infinity }, "u"); expect(account.listMoneyLogs).toHaveBeenCalledWith(7, 1, 10000, "u"); expect(orders.listByPlayer).toHaveBeenLastCalledWith(7, "u", undefined);
  });
  it("parses order JSON only after ownership and blocks every PF identity source", async () => {
    for (const body of [{ type: "PredictFun" }, { orders: '[{"provider":"PredictFun"}]' }]) expect((await service.handleSaveOrder({ playerId: 7, ...body }, "u")).ok).toBe(false); expect(orders.saveOrder).not.toHaveBeenCalled(); ports.owned.mockResolvedValueOnce({ ok: false, msg: "denied" }); expect(await service.handleSaveOrder({ playerId: 7, orders: "bad" }, "u")).toEqual({ ok: false, msg: "denied" });
  });
  it("forwards ordinary order data and exact monitor write options", async () => {
    await service.handleSaveOrder({ playerId: 7, Type: "OB", orders: "{}", rayMonitorOnly: "true" }, "u"); expect(orders.saveOrder).toHaveBeenCalledWith(7, {}, "u", "OB", undefined); await service.handleSaveOrder({ playerId: 7, orders: "[]", rayMonitorOnly: true }, "u"); expect(orders.saveOrder).toHaveBeenLastCalledWith(7, [], "u", "", { rayMonitorOnly: true });
  });
  it("always enters the account transaction and rejects empty overwrite inside its snapshot", async () => {
    expect(await service.handleSaveAccounts([], "u")).toEqual({ ok: false, msg: "禁止用空列表覆盖已有账号，请刷新页面后重试" }); expect(db.saveAccountsTransactionForUser).toHaveBeenCalledWith("u", [], expect.any(Function)); snapshot([], []); expect(await service.handleSaveAccounts([], "u")).toEqual({ ok: true, info: true });
  });
  it("rejects nonarrays, duplicate IDs and foreign owners before publishing prepared accounts", async () => {
    for (const rows of [{}, [{ accountId: 7 }, { AccountId: "7" }], [{ accountId: 0 }]]) expect((await service.handleSaveAccounts(rows, "u")).ok).toBe(false); snapshot([], [player({ ownerUserId: "other" })]); expect((await service.handleSaveAccounts([{ accountId: 7 }], "u")).ok).toBe(false); expect(state.prepared).toBeNull();
  });
  it("preserves stored credentials, sport credentials and player provider without mutating inputs", async () => {
    const sportOb = { token: "abcdef1234567890", gateway: "https://sport.example", venueMemberId: "123456789012345678", venueAccountName: "name" }; snapshot([{ accountId: 7, provider: "OB", token: "123456789", sportOb }]); const incoming = Object.freeze({ accountId: 7, provider: "PredictFun", sportOb: { token: "forged" }, balance: 0, totalBalance: 0 }); expect((await service.handleSaveAccounts([incoming], "u")).ok).toBe(true); expect(state.prepared[0]).toMatchObject({ provider: "OB", token: "123456789", balance: 12, totalBalance: 12, sportOb }); expect(incoming.provider).toBe("PredictFun");
  });
  it("keeps PF legacy credit migration and prevents client balance replacement", async () => {
    snapshot([{ accountId: 7, provider: "PredictFun" }], [player({ provider: "PredictFun", totalBalance: 0, credit: 88.5 })]); expect((await service.handleSaveAccounts([{ accountId: 7, provider: "OB", balance: 999 }], "u")).ok).toBe(true); expect(state.prepared[0]).toMatchObject({ provider: "PredictFun", balance: 88.5, totalBalance: 88.5, credit: 0 });
  });
  it("rejects PM private key persistence through the unchanged DTO policy", async () => {
    snapshot([{ accountId: 7, provider: "Polymarket" }], [player({ provider: "Polymarket" })]); const result = await service.handleSaveAccounts([{ accountId: 7, provider: "Polymarket", token: JSON.stringify({ privateKey: "synthetic" }) }], "u"); expect(result.ok).toBe(false); expect(state.prepared).toBeNull();
  });
  it("keeps unique conflict response handling while propagating ordinary transaction errors", async () => {
    db.saveAccountsTransactionForUser.mockRejectedValueOnce(Object.assign(Error("occupied"), { code: "23505", constraint: "venue_account_key" })); expect(await service.handleSaveAccounts([], "u")).toEqual({ ok: false, msg: "occupied" }); const failure = Error("database"); db.saveAccountsTransactionForUser.mockRejectedValueOnce(failure); await expect(service.handleSaveAccounts([], "u")).rejects.toBe(failure);
  });
  it("changes only sportOb through partial account mutation without pruning unrelated accounts", async () => {
    snapshot([{ accountId: 7, provider: "OB", token: "123456789", venueAccountName: "name" }, { accountId: 8, provider: "PB" }]); const patch = { accountId: 7, token: "abcdef1234567890", gateway: "https://sport.example", venueMemberId: "123456789012345678", venueAccountName: "name" }; expect((await service.handleSaveSportAccount(patch, "u")).ok).toBe(true); expect(db.mutateAccountsForUser).toHaveBeenCalledWith("u", [7], expect.any(Function)); expect(state.prepared).toHaveLength(2); expect(state.prepared[0].token).toBe("123456789"); expect(state.prepared[0].sportOb.token).toBe(patch.token);
  });
  it("retains sports clear behavior and rejects malformed identity without writes", async () => {
    snapshot([{ accountId: 7, provider: "OB", sportOb: { token: "old" } }]); expect((await service.handleSaveSportAccount({ accountId: 7, token: "" }, "u")).ok).toBe(true); expect(Object.hasOwn(state.prepared[0], "sportOb")).toBe(false); expect((await service.handleSaveSportAccount({ accounts: "bad" }, "u")).ok).toBe(false);
  });
  it("keeps ACCOUNT parse errors and profile-setting persistence boundaries", async () => {
    expect(await service.handleSaveData("ACCOUNT", "bad", "u")).toEqual({ ok: false, msg: "ACCOUNT JSON 无效" }); expect(db.saveAccountsTransactionForUser).not.toHaveBeenCalled(); host.setUserSetting.mockRejectedValue(Error("save")); expect(await service.handleSaveData("USERCONFIG", null, "u")).toEqual({ ok: false, msg: "设置保存失败，请重试" }); expect(host.setUserSetting).toHaveBeenCalledWith("u", "USERCONFIG", "");
  });
  it("scrubs account reads and retains shared info/direct identity without changing cache rows", () => {
    const raw = { accountId: 7, provider: "Polymarket", token: JSON.stringify({ walletAddress: "wallet", privateKey: "synthetic" }) }; host.getAccountsForUser.mockReturnValue([raw]); const result = service.handleGetData("ACCOUNT", "u"); expect(result.info).toBe(result.direct); expect(JSON.stringify(result.info)).not.toContain("synthetic"); expect(raw.token).toContain("synthetic");
  });
  it("preserves profile KV arrays, objects, primitives and empty values", () => {
    for (const [raw, expected] of [[null, { success: 1, msg: "ok" }], ['{"rate":2}', { rate: 2 }], ["[1]", [1]], ["bad", "bad"]]) { host.getUserSetting.mockReturnValue(raw); expect(service.handleGetData("USERCONFIG", "u").direct).toEqual(expected); } host.getUserSetting.mockReturnValue("7"); expect(service.handleGetData("PROXY", "u").direct).toEqual([]);
  });
  it("retains binding parsing and rebind alias validation and error messages", async () => {
    expect((await service.handleSaveOrderBind({ orders: "bad" }, "u")).ok).toBe(false); orders.saveOrderBind.mockResolvedValue(true); await service.handleSaveOrderBind({ orders: "[{}]" }, "u"); expect(orders.saveOrderBind).toHaveBeenCalledWith([{}], "u"); orders.rebindOrderLink.mockResolvedValue({ ok: true, orderId: "o", fromLinkId: 1, toLinkId: -2 }); expect((await service.handleRebindOrderLink({ OrderID: " o ", LinkID: "-2" }, "u")).ok).toBe(true); expect(orders.rebindOrderLink).toHaveBeenCalledWith("u", "o", -2);
  });
  it("runs observation ingestion before ordinary log title validation and preserves returned identity", async () => {
    const observation = { ok: true, info: { accepted: 1 } }; ports.observation.mockResolvedValue(observation); expect(await service.handleSaveUserLog({}, "u")).toBe(observation); expect(account.saveUserLog).not.toHaveBeenCalled(); expect(await service.handleSaveUserLog({}, "")).toEqual({ ok: false, msg: "请先登录" });
  });
  it("serializes ordinary user log data with data-before-rows precedence", async () => {
    account.saveUserLog.mockResolvedValue(true); await service.handleSaveUserLog({ title: " title ", data: { x: 1 }, rows: "ignored" }, "u"); expect(account.saveUserLog).toHaveBeenCalledWith("u", "title", '{"x":1}'); account.saveUserLog.mockResolvedValue(false); expect((await service.handleSaveUserLog({ title: "t", rows: [] }, "u")).ok).toBe(false);
  });
  it("preserves user list casing and order query numeric defaults", async () => {
    db.listProfileRows.mockReturnValue([{ id: 7, user_name: "n" }]); expect(service.handleGetUsers()).toEqual({ ok: true, info: [{ userId: "7", userName: "n", isOnline: 1 }] }); orders.listByDatePage.mockResolvedValue({ list: [], total: 9 }); expect((await service.handleGetOrderList({ pageIndex: -1, pageSize: "2.5" }, "u")).info).toMatchObject({ total: 9, pageIndex: -1, pageSize: 2.5 }); expect(orders.listByDatePage).toHaveBeenCalledWith("day", "u", -1, 2.5);
  });
});
