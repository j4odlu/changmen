import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, ssrContextKey } from "vue";
import AdminBlackMoneyView from "./AdminBlackMoneyView.vue";

const ports = vi.hoisted(() => ({ query: vi.fn(), users: vi.fn(), teams: vi.fn(), admin: true }));
vi.mock("@/api/admin", () => ({ getAdminBlackMoney: ports.query, getAdminUsers: ports.users, getTeams: ports.teams }));
vi.mock("@/stores/userStore", () => ({ useUserStore: () => ({ get isAdmin() { return ports.admin; } }) }));
vi.mock("@/components/admin/AdminLayout.vue", () => ({ default: {} }));
vi.mock("@/components/account/MoneyEvidenceDialog.vue", () => ({ default: {} }));
vi.mock("element-plus/es/components/base/style/css", () => ({}));
vi.mock("element-plus/es/components/button/style/css", () => ({}));
vi.mock("element-plus/es/components/date-picker/style/css", () => ({}));
vi.mock("element-plus/es/components/input/style/css", () => ({}));
vi.mock("element-plus/es/components/select/style/css", () => ({}));
vi.mock("element-plus/es/components/option/style/css", () => ({}));
vi.mock("element-plus/es/components/table/style/css", () => ({}));
vi.mock("element-plus/es/components/table-column/style/css", () => ({}));
vi.mock("element-plus/es/components/pagination/style/css", () => ({}));
vi.mock("element-plus/es/components/loading/style/css", () => ({}));
vi.mock("element-plus/es/components/tabs/style/css", () => ({}));
vi.mock("element-plus/es/components/tab-pane/style/css", () => ({}));
vi.mock("element-plus/es/components/radio-group/style/css", () => ({}));
vi.mock("element-plus/es/components/radio-button/style/css", () => ({}));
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
interface State {
  optionsReady: boolean;
  groupMode: "user" | "account" | "list";
  groups: Map<string, { rows: { id: number }[] }>;
  onTeamChange: () => Promise<void>;
  filters: { userId: string; teamId: string; keyword: string };
  month: string;
  result: unknown;
  error: string;
  optionsError: string;
  pageIndex: number;
  search: () => Promise<void>;
  changePage: (page: number, size: number) => void;
}
let app: ReturnType<typeof renderer.createApp>;
async function mount() {
  app = renderer.createApp({ ...AdminBlackMoneyView, render: () => h("div") });
  app.provide(ssrContextKey, {});
  const vm = app.mount(node());
  await vi.advanceTimersByTimeAsync(0);
  return (vm.$ as unknown as { setupState: State }).setupState;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); ports.admin = true;
  ports.query.mockResolvedValue({ list: [], totals: [], total: 0, pageIndex: 1, pageSize: 20 });
  ports.users.mockResolvedValue([]); ports.teams.mockResolvedValue([]);
});
afterEach(() => { app?.unmount(); vi.useRealTimers(); });
describe("黑钱查询页面", () => {
  it("selects the first team and resets user and page when switching teams", async () => {
    ports.teams.mockResolvedValue([{ id: "a", name: "甲" }, { id: "b", name: "乙" }]);
    const state = await mount();
    expect(ports.query).toHaveBeenCalledWith(expect.objectContaining({ teamId: "a" }));
    state.filters.userId = "u";
    state.pageIndex = 2;
    state.filters.teamId = "b";
    const switching = state.onTeamChange();
    expect(state.result).toBeNull();
    await switching;
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: "b", userId: "", pageIndex: 1 }));
  });
  it("waits for the default team before enabling filters", async () => {
    let finish!: (teams: unknown[]) => void;
    ports.teams.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const state = await mount();
    expect(state.optionsReady).toBe(false);
    expect(ports.query).not.toHaveBeenCalled();
    finish([{ id: "a", name: "甲" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.optionsReady).toBe(true);
    expect(state.filters.teamId).toBe("a");
  });
  it("groups by user by default and separates identically named users and accounts by ID", async () => {
    const row = { userName: "同名", playerName: "同名账号", userId: "u", playerId: 1 };
    ports.query.mockResolvedValue({ list: [
      { ...row, id: 3 },
      { ...row, id: 2, userId: "v" },
      { ...row, id: 1, playerId: 2 },
    ], total: 3, totals: [] });
    const state = await mount();
    expect(state.groupMode).toBe("user");
    expect([...state.groups.values()].map(group => group.rows.map(r => r.id))).toEqual([[3, 1], [2]]);
    state.groupMode = "account";
    expect(state.groups.size).toBe(3);
    expect(ports.query).toHaveBeenCalledTimes(1);
  });
  it("queries on entry, applies filters on search and keeps applied filters when paging", async () => {
    const state = await mount();
    expect(ports.query).toHaveBeenCalledTimes(1);
    state.filters.userId = "selected"; state.filters.keyword = "remark";
    state.month = "2026-12";
    await state.search();
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "selected", keyword: "remark", month: "2026-12", pageIndex: 1 }));
    state.filters.keyword = "unsubmitted";
    state.changePage(2, 20); await vi.advanceTimersByTimeAsync(0);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: "remark", pageIndex: 2 }));
    state.changePage(2, 50); await vi.advanceTimersByTimeAsync(0);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ pageIndex: 1, pageSize: 50 }));
  });
  it("ignores obsolete responses and shows failures without stale summaries", async () => {
    const state = await mount();
    let finish!: (data: unknown) => void;
    ports.query.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const old = state.search();
    ports.query.mockResolvedValueOnce({ list: [], totals: [], total: 5 });
    await state.search();
    finish({ list: [], totals: [], total: 99 }); await old;
    expect(state.result).toMatchObject({ total: 5 });
    ports.query.mockRejectedValueOnce(new Error("数据库不可用"));
    await state.search();
    expect(state.error).toBe("数据库不可用"); expect(state.result).toBeNull();
  });
  it("keeps querying if filter options fail and omits team selection for leaders", async () => {
    ports.admin = false; ports.users.mockRejectedValue(new Error("offline"));
    const state = await mount();
    expect(state.optionsError).toContain("筛选选项加载失败");
    expect(ports.teams).not.toHaveBeenCalled();
    state.filters.teamId = "foreign"; state.month = "2026-11";
    await state.search();
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: "", month: "2026-11" }));
  });
});
