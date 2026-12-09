import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, ssrContextKey } from "vue";
import MoneyInfoDialog from "./MoneyInfoDialog.vue";
import MoneyLogDialog from "./MoneyLogDialog.vue";

const ports = vi.hoisted(() => ({ get: vi.fn(), evidence: vi.fn(), save: vi.fn(), list: vi.fn(), error: vi.fn(), warning: vi.fn(), confirm: vi.fn(), load: vi.fn(), provider: "OB", balance: 100 as number | undefined, totalProfit: 12, accounts: [{ accountId: 7 }] }));
vi.mock("@/api/esport", () => ({ getMoneyLog: ports.get, saveMoneyLogWithResult: ports.save, getMoneyLogs: ports.list, deleteMoneyLog: vi.fn() }));
vi.mock("@/api/moneyEvidence", () => ({ getMoneyLogEvidence: ports.evidence }));
vi.mock("element-plus", async original => ({ ...await original<typeof import("element-plus")>(), ElMessage: { error: ports.error, warning: ports.warning, success: vi.fn() }, ElMessageBox: { confirm: ports.confirm } }));
vi.mock("@/stores/accountStore", () => ({ useAccountStore: () => ({ findAccount: () => ({ provider: ports.provider, balance: ports.balance, totalProfit: ports.totalProfit, credit: 0 }), loadAccounts: ports.load, get accounts() { return ports.accounts; }, set accounts(value) { ports.accounts = value; } }) }));
vi.mock("./MoneyRiskView.vue", () => ({ default: {} }));
vi.mock("./MoneyEvidenceDialog.vue", () => ({ default: {} }));
vi.mock("element-plus/es/components/base/style/css", () => ({}));
vi.mock("element-plus/es/components/dialog/style/css", () => ({}));
vi.mock("element-plus/es/components/form/style/css", () => ({}));
vi.mock("element-plus/es/components/form-item/style/css", () => ({}));
vi.mock("element-plus/es/components/button/style/css", () => ({}));
vi.mock("element-plus/es/components/input/style/css", () => ({}));
vi.mock("element-plus/es/components/radio-group/style/css", () => ({}));
vi.mock("element-plus/es/components/radio-button/style/css", () => ({}));
vi.mock("element-plus/es/components/date-picker/style/css", () => ({}));
vi.mock("element-plus/es/components/switch/style/css", () => ({}));
vi.mock("element-plus/es/components/row/style/css", () => ({}));
vi.mock("element-plus/es/components/col/style/css", () => ({}));
vi.mock("element-plus/es/components/statistic/style/css", () => ({}));
vi.mock("element-plus/es/components/alert/style/css", () => ({}));
vi.mock("element-plus/es/components/table/style/css", () => ({}));
vi.mock("element-plus/es/components/table-column/style/css", () => ({}));
vi.mock("element-plus/es/components/pagination/style/css", () => ({}));
vi.mock("element-plus/es/components/empty/style/css", () => ({}));
vi.mock("element-plus/es/components/loading/style/css", () => ({}));

interface Host { children: Host[]; parent: Host | null }
const node = (): Host => ({ children: [], parent: null });
const renderer = createRenderer<Host, Host>({
  createElement: node,
  createText: node,
  createComment: node,
  insert(child, parent) { child.parent = parent; parent.children.push(child); },
  remove() {},
  setText() {},
  setElementText() {},
  patchProp() {},
  parentNode: child => child.parent,
  nextSibling: () => null,
});
const apps: ReturnType<typeof renderer.createApp>[] = [];
async function mount<T>(component: typeof MoneyInfoDialog | typeof MoneyLogDialog, props: Record<string, unknown>): Promise<T> {
  const app = renderer.createApp({ ...component, render: () => h("div") }, props);
  apps.push(app); app.provide(ssrContextKey, {});
  const vm = app.mount(node());
  await vi.advanceTimersByTimeAsync(0);
  return (vm.$ as unknown as { setupState: T }).setupState;
}
interface InfoState {
  form: { Type: string; Money: number };
  moneyInput: string | number;
  canSave: boolean;
  saveLabel: string;
  visible: boolean;
  newEvidence: string | undefined;
  save: () => Promise<void>;
  selectEvidence: (event: Event) => void;
}
interface RecordsState {
  displayBalance: number | undefined;
  accountProfit: number | undefined;
  logs: { Type: string }[];
  lossLogs: { Type: string }[];
  pageIndex: number;
  lossPageIndex: number;
  infoMode: string;
  infoOpen: boolean;
  editLogId?: number;
  canCreateLoss: boolean;
  recordGroups: { key: string }[];
  rechargeTotal: number;
  withdrawTotal: number;
  visible: boolean;
  onInfoSaved: (accountDeleted: boolean) => void;
  onInfoClosed: () => Promise<void>;
  setGroupPage: (group: "funding" | "loss", page: number) => void;
  openCreate: (mode: "funding" | "loss") => void;
  openEdit: (row: { ID: number; Type: string }) => void;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  ports.provider = "OB";
  ports.balance = 100;
  ports.accounts = [{ accountId: 7 }];
  ports.confirm.mockResolvedValue("confirm");
  ports.load.mockResolvedValue(undefined);
  ports.evidence.mockResolvedValue(null); ports.save.mockResolvedValue({ saved: true, accountDeleted: false });
  ports.get.mockResolvedValue({ ID: 9, Type: "Lose", Money: 80 });
  ports.list.mockResolvedValue({ data: [], list: [] });
});
afterEach(() => { for (const app of apps.splice(0)) app.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("money record separation and mandatory loss evidence", () => {
  it.each(["abc", "12abc", "", " ", "NaN", "Infinity", 0, -1, Infinity])("blocks invalid loss amount %s before confirmation or API calls", async (amount) => {
    const loss = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "loss" });
    loss.newEvidence = "data:image/png;base64,new"; loss.moneyInput = amount;
    expect(loss.canSave).toBe(false); await loss.save();
    expect(ports.confirm).not.toHaveBeenCalled(); expect(ports.save).not.toHaveBeenCalled();
  });
  it("warns and avoids claiming deletion when an older backend only saved the record", async () => {
    const loss = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "loss" });
    loss.moneyInput = "12.50"; loss.newEvidence = "data:image/png;base64,new";
    await loss.save();
    expect(ports.save).toHaveBeenCalledWith(expect.objectContaining({ money: "12.50", deleteAccountAfterSave: true }));
    expect(ports.warning).toHaveBeenCalledWith(expect.stringContaining("删除未获确认"));
    expect(loss.visible).toBe(false); expect(ports.accounts).toEqual([{ accountId: 7 }]);
  });
  it.each([undefined, NaN, Infinity])("does not show unknown balance %s or compute a false profit", async (balance) => {
    ports.balance = balance;
    ports.list.mockResolvedValue({ data: [{ Type: "Recharge", Money: 100, Currency: "CNY" }] });
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(records.displayBalance).toBeUndefined(); expect(records.accountProfit).toBeUndefined();
    expect(records.rechargeTotal).toBe(100);
  });
  it("keeps real zero balances valid and calculates funding profit normally", async () => {
    ports.balance = 0;
    ports.list.mockResolvedValue({ data: [{ Type: "Recharge", Money: 100, Currency: "CNY" }] });
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(records.displayBalance).toBe(0); expect(records.accountProfit).toBe(-100);
  });
  it("keeps PredictFun order profit independent of an unavailable wallet balance", async () => {
    ports.provider = "PredictFun"; ports.balance = undefined;
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(records.displayBalance).toBeUndefined(); expect(records.accountProfit).toBe(12);
  });
  it("confirms new losses before saving while funding and loss edits keep the save button", async () => {
    const loss = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "loss" });
    loss.form.Money = 80; loss.newEvidence = "data:image/png;base64,new";
    expect(loss.saveLabel).toBe("账户被黑，删除账号");
    ports.confirm.mockRejectedValueOnce("cancel");
    await loss.save();
    expect(ports.confirm).toHaveBeenCalledWith(expect.stringContaining("保存后账户将自动删除"), "账户被黑", expect.any(Object));
    expect(ports.save).not.toHaveBeenCalled(); expect(loss.visible).toBe(true);
    ports.save.mockResolvedValueOnce({ saved: false, accountDeleted: false });
    await loss.save(); expect(loss.visible).toBe(true);
    ports.save.mockResolvedValueOnce({ saved: true, accountDeleted: true });
    await loss.save(); expect(loss.visible).toBe(false);
    const funding = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "funding" });
    funding.form.Money = 20; expect(funding.saveLabel).toBe("保存");
    ports.confirm.mockClear(); await funding.save(); expect(ports.confirm).not.toHaveBeenCalled();
    expect(ports.save.mock.lastCall?.[0]).not.toHaveProperty("deleteAccountAfterSave");
    ports.evidence.mockResolvedValue("data:image/png;base64,stored");
    const edit = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, logId: 9, mode: "loss" });
    expect(edit.saveLabel).toBe("保存"); await edit.save(); expect(ports.confirm).not.toHaveBeenCalled();
  });
  it("removes the saved loss account locally and closes without requerying a deleted account's logs", async () => {
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    ports.accounts.push({ accountId: 8 });
    ports.list.mockClear(); records.onInfoSaved(true); await records.onInfoClosed();
    expect(ports.accounts).toEqual([{ accountId: 8 }]); expect(records.visible).toBe(false);
    expect(ports.list).not.toHaveBeenCalled(); expect(ports.load).toHaveBeenCalledOnce();
  });
  it("keeps funding edits independent of the loss evidence API", async () => {
    ports.get.mockResolvedValue({ ID: 9, Type: "Recharge", Money: 80 });
    ports.evidence.mockRejectedValue(new Error("截图存储尚未配置"));
    const info = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, logId: 9, mode: "funding" });
    expect(ports.evidence).not.toHaveBeenCalled();
    expect(info.canSave).toBe(true);
    expect(ports.error).not.toHaveBeenCalled();
  });
  it("hides the whole empty loss section on unsupported accounts while keeping the OB entry", async () => {
    const ob = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(ob.recordGroups.map(group => group.key)).toEqual(["funding", "loss"]);
    ports.provider = "Polymarket";
    const other = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 8 });
    expect(other.recordGroups.map(group => group.key)).toEqual(["funding"]);
  });
  it("blocks new losses on other platforms while keeping funding and historical loss editing available", async () => {
    ports.provider = "Polymarket";
    ports.list.mockResolvedValue({ data: [{ ID: 9, Type: "Lose", Money: 80 }], list: [] });
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(records.canCreateLoss).toBe(false);
    expect(records.lossLogs).toHaveLength(1);
    expect(records.recordGroups.map(group => group.key)).toEqual(["funding", "loss"]);
    records.openCreate("loss"); expect(records.infoOpen).toBe(false);
    records.openCreate("funding"); expect(records.infoOpen).toBe(true); expect(records.infoMode).toBe("funding");
    records.openEdit({ ID: 9, Type: "Lose" });
    expect(records.infoMode).toBe("loss"); expect(records.editLogId).toBe(9);
  });
  it("blocks new and legacy loss records without evidence; funding does not require screenshots", async () => {
    const loss = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "loss" });
    loss.form.Money = 80;
    expect(loss.form.Type).toBe("Lose"); expect(loss.canSave).toBe(false);
    await loss.save(); expect(ports.save).not.toHaveBeenCalled();
    const legacy = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, logId: 9, mode: "loss" });
    expect(legacy.canSave).toBe(false);
    const funding = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "funding" });
    funding.form.Money = 20; expect(funding.form.Type).toBe("Recharge"); expect(funding.canSave).toBe(true);
  });
  it("retains stored screenshots and submits a selected replacement; rejects invalid and oversized files", async () => {
    ports.evidence.mockResolvedValue("data:image/png;base64,stored");
    const info = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, logId: 9, mode: "loss" });
    expect(info.canSave).toBe(true);
    await info.save(); expect(ports.save).toHaveBeenLastCalledWith(expect.objectContaining({ evidenceDataUrl: undefined }));
    const choose = (type: string, size: number) => info.selectEvidence({ target: { files: [{ type, size }], value: "" } } as unknown as Event);
    choose("image/svg+xml", 20); choose("image/png", 1024 * 1024 + 1);
    expect(ports.error).toHaveBeenCalledTimes(2);
    vi.stubGlobal("FileReader", class {
      result = "data:image/png;base64,replacement";
      onload?: () => void;
      readAsDataURL() { this.onload?.(); }
    });
    choose("image/png", 20); await info.save();
    expect(ports.save).toHaveBeenLastCalledWith(expect.objectContaining({ evidenceDataUrl: "data:image/png;base64,replacement" }));
  });
  it("separates loss and funding records with independent pagination and unchanged funding totals", async () => {
    const funding = Array.from({ length: 12 }, (_, i) => ({ ID: i + 1, Type: "Recharge", Money: 10, Currency: "CNY" }));
    const loss = Array.from({ length: 11 }, (_, i) => ({ ID: i + 101, Type: "Lose", Money: 80, Currency: "CNY" }));
    ports.list.mockResolvedValue({ data: [...funding, ...loss], list: [...funding, ...loss].slice(0, 10) });
    const records = await mount<RecordsState>(MoneyLogDialog, { open: true, accountId: 7 });
    expect(records.logs).toHaveLength(10); expect(records.lossLogs).toHaveLength(10);
    expect(records.logs.every(row => row.Type === "Recharge")).toBe(true);
    expect(records.lossLogs.every(row => row.Type === "Lose")).toBe(true);
    records.setGroupPage("loss", 2); expect(records.lossLogs).toHaveLength(1); expect(records.pageIndex).toBe(1);
    records.setGroupPage("funding", 2); expect(records.logs).toHaveLength(2); expect(records.lossPageIndex).toBe(2);
    expect(records.rechargeTotal).toBe(120); expect(records.withdrawTotal).toBe(0);
    records.openCreate("loss"); expect(records.infoMode).toBe("loss");
    records.openCreate("funding"); expect(records.infoMode).toBe("funding");
  });
  it("waits for screenshot reading and ignores an older file selection finishing late", async () => {
    const readers: { result: string; onload?: () => void }[] = [];
    vi.stubGlobal("FileReader", class {
      result = "";
      onload?: () => void;
      constructor() { readers.push(this); }
      readAsDataURL() {}
    });
    const info = await mount<InfoState>(MoneyInfoDialog, { open: true, playerId: 7, mode: "loss" });
    info.form.Money = 80;
    const event = { target: { files: [{ type: "image/png", size: 20 }], value: "" } } as unknown as Event;
    info.selectEvidence(event); info.selectEvidence(event);
    expect(info.canSave).toBe(false);
    readers[0].result = "data:image/png;base64,old"; readers[0].onload?.();
    expect(info.newEvidence).toBeUndefined(); expect(info.canSave).toBe(false);
    readers[1].result = "data:image/png;base64,new"; readers[1].onload?.();
    expect(info.newEvidence).toBe("data:image/png;base64,new"); expect(info.canSave).toBe(true);
  });
});
