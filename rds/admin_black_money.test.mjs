import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAdminBlackMoney } from "./admin_black_money.js";

const ports = vi.hoisted(() => ({ query: vi.fn(), pool: vi.fn() }));
vi.mock("./rds/common.js", () => ({ getPgPool: ports.pool }));
beforeEach(() => {
  vi.clearAllMocks();
  ports.pool.mockReturnValue({ query: ports.query });
  ports.query.mockResolvedValue({ rows: [{ total: 0, list: [], totals: [] }] });
});
describe("admin Lose record query", () => {
  it("queries only Lose, preserves empty scopes and parameterizes all filters", async () => {
    const keyword = "x%' OR true --";
    await fetchAdminBlackMoney({ userIds: [], userId: "user", startAt: 1, endAt: 2, provider: "OB", keyword, pageIndex: 3, pageSize: 20 });
    const [sql, params] = ports.query.mock.calls[0];
    expect(sql).toContain("m.type = 'Lose'");
    expect(sql).toContain("m.user_id = ANY($1::uuid[])");
    expect(sql).toContain("m.user_id = $2::uuid");
    expect(sql).toContain("m.create_at >= $3");
    expect(sql).toContain("m.create_at < $4");
    expect(sql).toContain("p.owner_user_id = m.user_id");
    expect(sql).not.toContain("deleted_at IS NULL");
    expect(sql).not.toContain(keyword);
    expect(params).toEqual([[], "user", 1, 2, "OB", "%x\\%' OR true --%", 20, 40]);
    expect(sql).toContain("GROUP BY currency");
    expect(sql).toContain("ORDER BY create_at DESC, id DESC");
    expect(sql).toContain("COALESCE(NULLIF(BTRIM(p.account_data->>'venueAccountName'), ''), p.player_name, '') AS player_name");
    expect(sql).not.toMatch(/password|token|cookie|DELETE|UPDATE|INSERT|account_data\s*(?:,|AS\b)/);
  });
  it("returns summary even for an empty page, and propagates database failures", async () => {
    ports.query.mockResolvedValue({ rows: [{ total: 3, list: [], totals: [{ currency: "CNY", money: 99, count: 3 }] }] });
    expect(await fetchAdminBlackMoney({ pageIndex: 99, pageSize: 20 })).toEqual({ total: 3, list: [], totals: [{ currency: "CNY", money: 99, count: 3 }] });
    ports.query.mockRejectedValue(new Error("offline"));
    await expect(fetchAdminBlackMoney({ pageIndex: 1, pageSize: 20 })).rejects.toThrow("offline");
    ports.pool.mockReturnValue(null);
    await expect(fetchAdminBlackMoney({ pageIndex: 1, pageSize: 20 })).rejects.toThrow("数据库不可用");
  });
});
