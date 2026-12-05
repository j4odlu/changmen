import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultExtensionPrefs } from "@/types/extensionPrefs";
import { createDefaultUserConfig } from "@/types/userConfig";
import { LoseOrder } from "@/models/loseOrder";
import type { OrderRow } from "@/types/order";
import { sourceKey } from "./source";
const state = vi.hoisted(() => ({ user: {} as any, accounts: {} as any, queue: {} as any, matches: {} as any,
  orders: { orders: new Map<number, OrderRow[]>() }, positions: { value: [] as OrderRow[] }, selling: "" }));
vi.mock("@/stores/account/pmManualSell", () => ({ isPmManualSellInFlight: () => state.selling === "Polymarket" }));
vi.mock("@/stores/account/pfManualSell", () => ({ isPfManualSellInFlight: () => state.selling === "PredictFun" }));
vi.mock("@/stores/userStore", () => ({ useUserStore: () => state.user }));
vi.mock("@/stores/accountStore", () => ({ useAccountStore: () => state.accounts }));
vi.mock("@/stores/orderStore", () => ({ useOrderStore: () => state.orders }));
vi.mock("@/stores/matchStore", () => ({ useMatchStore: () => state.matches }));
vi.mock("@/stores/loseOrderStore", () => ({ useLoseOrderStore: () => state.queue }));
vi.mock("@/runtime/singleLegStrategy", () => ({ singleLegPositions: state.positions }));
import { handoffSingleLegOrders } from "./handoff";
const identity = { matchId: 1, betId: 2, round: 1, game: "csgo", matchTitle: "A vs B", betName: "map1" };
const makeRow = (id = "one", time = 1): OrderRow => ({ OrderID: id, Type: "OB", PlayerID: 1, Link: -1800000000000 - time,
  CreateAt: time, ClientMarket: identity, Item: "A", Status: "None", BetMoney: 100, Odds: 2 });
let time = 1800000000000, quote = 2.1;
async function tick() { vi.spyOn(Date, "now").mockReturnValue(time += 2000); await handoffSingleLegOrders(vi.fn()); }
function load(rows: OrderRow[]) { state.positions.value = rows; state.orders.orders = new Map(rows.map(r => [Number(r.Link), [r]])); }
beforeEach(() => {
  localStorage.clear(); vi.restoreAllMocks(); quote = 2.1; state.selling = "";
  state.user = { userId: "u", isLoggedIn: true, config: { ...createDefaultUserConfig(), makeUp: true },
    extensionPrefs: { ...createDefaultExtensionPrefs(), singleLeg9999Makeup: true, makeupOddsBand: { ...createDefaultExtensionPrefs().makeupOddsBand, enabled: true } } };
  state.accounts = { adminWorkspacePreview: false, findAccount: () => ({ accountId: 1, provider: "OB" }) };
  state.queue = { orders: new Map<number, LoseOrder>(), createOrder: vi.fn((order: LoseOrder) => state.queue.orders.set(order.betId, order)),
    removeOrder: vi.fn((id: number) => state.queue.orders.delete(id)) };
  state.matches = { matchs: [{ id: 1, game: "csgo", title: "A vs B", bets: [{ id: 2, round: 1, homeName: "A", awayName: "B", getBetName: () => "map1",
    items: [{ type: "OB", getOdds: () => quote }] }] }] };
  load([makeRow()]);
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, action: (lock: object) => void) => action({}) } });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("admission to the original makeup queue", () => {
  it("keeps switches-off, band-off, logged-out and preview states idle", async () => {
    state.user.extensionPrefs.singleLeg9999Makeup = false; await tick();
    state.user.extensionPrefs.singleLeg9999Makeup = true; state.user.extensionPrefs.makeupOddsBand.enabled = false; await tick();
    state.user.extensionPrefs.makeupOddsBand.enabled = true; state.user.isLoggedIn = false; await tick();
    state.user.isLoggedIn = true; state.accounts.adminWorkspacePreview = true; await tick();
    expect(state.queue.createOrder).not.toHaveBeenCalled();
  });
  it("does not occupy a queue slot inside the band or overwrite an existing ordinary queue", async () => {
    quote = 2; await tick(); expect(state.queue.orders.size).toBe(0);
    quote = 2.1; const ordinary = new LoseOrder({ betId: 2, linkId: 100 }); state.queue.orders.set(2, ordinary);
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled(); expect(state.queue.orders.get(2)).toBe(ordinary);
  });
  it("hands existing orders off individually in FIFO order and never replays consumed or cancelled sources", async () => {
    load([makeRow("new", 2), makeRow("old", 1)]);
    await tick(); expect(state.queue.orders.get(2)?.singleLegSource).toBe(sourceKey("u", makeRow("old", 1)));
    const first = state.queue.orders.get(2)!;
    expect(first.toJSON()).toMatchObject({ target: "Away", betMoney: 100, betOdds: 2, isCreateOrder: false, betCount: 1 });
    await tick(); expect(state.queue.createOrder).toHaveBeenCalledTimes(1);
    state.queue.orders.clear(); await tick(); expect(state.queue.orders.get(2)?.singleLegSource).toBe(sourceKey("u", makeRow("new", 2)));
    state.queue.orders.clear(); await tick(); expect(state.queue.createOrder).toHaveBeenCalledTimes(2);
  });
  it("reconciles a restored tagged queue with its admission ledger before it is consumed", async () => {
    state.queue.orders.set(2, new LoseOrder({ betId: 2, singleLegSource: sourceKey("u", makeRow()) }));
    await tick(); state.queue.orders.clear(); await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
  });
  it("does not admit pending, GTC, unknown identity or already paired orders", async () => {
    for (const patch of [{ Status: "Pending" }, { PmOrderType: "GTC" as const }, { ClientMarket: undefined }, { Item: "unknown" }]) {
      load([{ ...makeRow(), ...patch }]); await tick();
    }
    const original = makeRow(); state.positions.value = [original]; state.orders.orders.set(Number(original.Link), [original, { ...original, OrderID: "peer", Item: "B" }]);
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
  });
  it("keeps storage failures before any executable entry and rolls back only its own failed insert", async () => {
    const fail = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw Error("quota"); });
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled(); fail.mockRestore();
    state.queue.createOrder.mockImplementation((order: LoseOrder) => { state.queue.orders.set(order.betId, order); throw Error("session full"); });
    await tick(); expect(state.queue.orders.size).toBe(0);
    await tick(); expect(state.queue.createOrder).toHaveBeenCalledTimes(1);
  });
  it("respects a contended browser lock and an owner change while waiting for admission", async () => {
    vi.stubGlobal("navigator", { locks: { request: async (_n: string, _o: unknown, cb: (lock: null) => void) => cb(null) } });
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { locks: { request: async (_n: string, _o: unknown, cb: (lock: object) => void) => { state.user.userId = "other"; cb({}); } } });
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
  });
  it("reserves previously submitted experimental records instead of replaying them", async () => {
    localStorage.setItem("changmen:single-leg-makeup:v1:u", JSON.stringify([{ key: JSON.stringify(["OB", 1, "one"]), receipts: [{}] }]));
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
  });
  it("uses the independent LOS switch", async () => {
    load([{ ...makeRow(), Link: -(6000000000000000 + 1800000000000) }]);
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
    state.user.extensionPrefs.lowOddsSingleMakeup = true; await tick(); expect(state.queue.createOrder).toHaveBeenCalledOnce();
  });
  it.each(["Polymarket", "PredictFun"])("does not hand off %s while the original position is being sold", async (type) => {
    const row = { ...makeRow(), Type: type, PmTokenId: "h", PfTokenId: "h", PmStakeUsdc: 50, PmShares: 100,
      PfNotionalUsdt: 50, PfHoldShares: 100 };
    load([row]);
    state.accounts.findAccount = () => ({ accountId: 1, provider: type });
    state.matches.matchs[0].bets[0].items = [{ type, homeId: "h", awayId: "a", getOdds: () => quote }];
    state.selling = type;
    await tick(); expect(state.queue.createOrder).not.toHaveBeenCalled();
    state.selling = "";
    await tick(); expect(state.queue.createOrder).toHaveBeenCalledOnce();
  });
});
