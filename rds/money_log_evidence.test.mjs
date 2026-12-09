import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMoneyLogEvidence, parseMoneyLogEvidence, saveMoneyLogWithEvidence } from "./money_log_evidence.ts";

const ports = vi.hoisted(() => ({ query: vi.fn(), connect: vi.fn(), release: vi.fn(), upsert: vi.fn() }));
vi.mock("./rds/common.js", () => ({ getPgPool: () => ({ connect: ports.connect, query: ports.query }) }));
vi.mock("./money_log_persistence.ts", () => ({ upsertMoneyLog: ports.upsert }));
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Zp8AAAAASUVORK5CYII=";
const row = { user_id: "owner", player_id: 7, type: "Lose", money: 8 };
beforeEach(() => {
  vi.clearAllMocks();
  ports.query.mockResolvedValue({ rows: [] });
  ports.connect.mockResolvedValue({ query: ports.query, release: ports.release });
  ports.upsert.mockResolvedValue({ ...row, id: 9 });
});
describe("private money evidence", () => {
  it("keeps legacy new-loss requests non-destructive unless deletion is explicit", async () => {
    expect(await saveMoneyLogWithEvidence(row, png)).toMatchObject({ accountDeleted: false });
    expect(ports.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE players"))).toBe(false);
  });
  it.each([undefined, null, "abc", "12abc", "", true, [], 0, -1, Infinity, NaN])("rejects invalid loss amount %j before writing", async (money) => {
    await expect(saveMoneyLogWithEvidence({ ...row, money }, png, { deleteAccount: true })).rejects.toThrow("被黑金额");
    expect(ports.upsert).not.toHaveBeenCalled(); expect(ports.connect).not.toHaveBeenCalled();
  });
  it("commits new loss evidence and owned account soft deletion together without changing balances or history", async () => {
    ports.query.mockImplementation(async sql => ({ rows: sql.startsWith("UPDATE players") ? [{ id: 7 }] : [] }));
    await expect(saveMoneyLogWithEvidence(row, png, { deleteAccount: true })).resolves.toMatchObject({ id: 9, accountDeleted: true });
    const queries = ports.query.mock.calls.map(call => call[0]);
    const archive = queries.findIndex(sql => sql.startsWith("UPDATE players"));
    expect(archive).toBeGreaterThan(queries.findIndex(sql => sql.startsWith("INSERT INTO money_log_evidence")));
    expect(queries[archive]).toContain("owner_user_id=$4::uuid AND deleted_at IS NULL");
    expect(ports.query.mock.calls[archive][1]).toEqual([7, expect.any(Number), "账户被黑", "owner"]);
    expect(queries[archive]).not.toMatch(/total_balance|credit/);
    expect(queries.join(" ")).not.toMatch(/DELETE FROM/);
    expect(queries.at(-1)).toBe("COMMIT");
  });
  it("rolls back the new loss and screenshot if the account is no longer active or owned", async () => {
    await expect(saveMoneyLogWithEvidence(row, png, { deleteAccount: true })).rejects.toThrow("未保存被黑记录");
    expect(ports.query).toHaveBeenCalledWith("ROLLBACK");
    expect(ports.query).not.toHaveBeenCalledWith("COMMIT");
  });
  it("does not delete accounts when editing losses or saving funding records", async () => {
    ports.query.mockImplementation(async sql => ({ rows: sql.includes("FOR UPDATE") ? [{ user_id: "owner", player_id: 7 }] : [] }));
    await saveMoneyLogWithEvidence({ ...row, id: 9 }, png);
    await saveMoneyLogWithEvidence({ ...row, type: "Recharge" }, undefined);
    expect(ports.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE players"))).toBe(false);
  });
  it("accepts a bounded raster and rejects URLs, SVG, malformed base64 and mismatched content", () => {
    expect(parseMoneyLogEvidence(png).mime).toBe("image/png");
    for (const value of ["https://image.example/a.png", "data:image/svg+xml;base64,PHN2Zz4=", png.replace("image/png", "image/jpeg"), "data:image/png;base64,YWJj", "x".repeat(1500000)])
      expect(() => parseMoneyLogEvidence(value)).toThrow();
  });
  it("requires evidence for new and legacy loss records and rolls back before any money change", async () => {
    await expect(saveMoneyLogWithEvidence(row, undefined)).rejects.toThrow("必须提交");
    expect(ports.upsert).not.toHaveBeenCalled();
    expect(ports.query).toHaveBeenCalledWith("ROLLBACK");
    expect(ports.release).toHaveBeenCalled();
  });
  it("writes money and evidence on the same connection and rolls back a failed attachment", async () => {
    ports.query.mockImplementation(async (sql) => {
      if (sql.startsWith("INSERT INTO money_log_evidence"))
        throw new Error("disk full"); return { rows: [] };
    });
    await expect(saveMoneyLogWithEvidence(row, png)).rejects.toThrow("disk full");
    expect(ports.upsert).toHaveBeenCalledWith(row, expect.objectContaining({ client: expect.objectContaining({ query: ports.query }) }));
    expect(ports.query).toHaveBeenCalledWith("ROLLBACK");
    expect(ports.query).not.toHaveBeenCalledWith("COMMIT");
    expect(ports.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE players"))).toBe(false);
  });
  it("rejects another user's or another account's log before overwriting either record", async () => {
    ports.query.mockImplementation(async sql => ({ rows: sql.includes("FOR UPDATE") ? [{ user_id: "other", player_id: 7 }] : [] }));
    await expect(saveMoneyLogWithEvidence({ ...row, id: 9 }, png)).rejects.toThrow("不属于");
    expect(ports.upsert).not.toHaveBeenCalled();
  });
  it("preserves explicitly empty visibility and enforces ownership in screenshot reads", async () => {
    expect(await fetchMoneyLogEvidence(9, { userIds: [] })).toBeNull();
    expect(ports.query.mock.calls[0][0]).toContain("m.user_id=ANY($2::uuid[])");
    expect(ports.query.mock.calls[0][1]).toEqual([9, []]);
    await fetchMoneyLogEvidence(9, { userId: "owner" });
    expect(ports.query.mock.calls[1][1]).toEqual([9, "owner"]);
  });
});
