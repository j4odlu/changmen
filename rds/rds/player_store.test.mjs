import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  batchSavePlayerAccountRecords,
  batchUpdatePlayerDisplayNames,
  fetchBettingUserLogsInRange,
  fetchPlayersByIds,
  fetchDeletedAccountRecordsByOwner,
  saveAccountRecordsForOwner,
  updatePlayerBalanceRow,
} from "./player_store.js";

const queryMock = vi.fn();

vi.mock("./common.js", () => ({
  getPgPool: () => ({ query: queryMock, connect: async () => ({ query: queryMock, release: vi.fn() }) }),
  _jsonb: (val, fallback) => JSON.stringify(val ?? fallback ?? null),
}));

describe("player_store batch SQL", () => {
  beforeEach(() => {
    queryMock.mockReset();
    queryMock.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  it("atomically stores the balance success time with a valid zero balance", async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 7, total_balance: 0 }] });
    await updatePlayerBalanceRow(7, 0, "owner");
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("jsonb_build_object('balanceUpdatedAt', $3::bigint)");
    expect(sql).toContain("deleted_at IS NULL AND owner_user_id = $4::uuid");
    expect(params).toEqual([7, 0, expect.any(Number), "owner"]);
  });

  it.each([undefined, null, true, "", " ", NaN, Infinity, {}, []])("does not write a balance or success time for invalid input %s", async balance => {
    expect(await updatePlayerBalanceRow(7, balance, "owner")).toBeNull();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("projects the persisted deletion reason separately and overrides account-data notes", async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 7, provider: "OB", total_balance: 80, deleted_at: 100,
      delete_description: "账户被黑", account_data: { description: "账户被黑", deletionType: "loss", _deletion: { kind: "manual", at: 100 } } }] });
    const [row] = await fetchDeletedAccountRecordsByOwner("owner");
    expect(row).toMatchObject({ accountId: 7, balance: 80, deletedAt: 100, deleteDescription: "账户被黑", deletionType: "manual" });
  });
  it("does not trust stale deletion metadata or standalone account-data type fields", async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 7, deleted_at: 101, delete_description: "账户被黑",
      account_data: { deletionType: "loss", _deletion: { kind: "loss", at: 100 } } }] });
    expect((await fetchDeletedAccountRecordsByOwner("owner"))[0].deletionType).toBeUndefined();
  });

  it("fetchPlayersByIds uses ANY($1::bigint[])", async () => {
    await fetchPlayersByIds([7, 8]);
    expect(queryMock).toHaveBeenCalledOnce();
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toMatch(/id = ANY\(\$1::bigint\[\]\)/);
    expect(params).toEqual([[7, 8]]);
  });

  it("prioritizes exact identities across time windows before limiting diagnostic logs", async () => {
    queryMock.mockResolvedValue({ rows: [{ id: 2, create_at: 5000 }, { id: 1, create_at: 1000 }, { id: 3, create_at: 2000 }] });
    const result = await fetchBettingUserLogsInRange("user-1", 1000, 2000, 2, { link: 123, orderIds: ["a.b"] });
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("OR ($5::text IS NOT NULL AND data ~ $5)");
    expect(sql).toContain("ORDER BY CASE WHEN");
    expect(params.slice(0, 4)).toEqual(["user-1", 1000, 2000, 3]);
    expect(params[4]).toContain("a\\.b");
    expect(result.rows.map(row => row.id)).toEqual([1, 2]);
    expect(result.truncated).toBe(true);
  });

  it("reports diagnostic database failures instead of returning empty evidence", async () => {
    queryMock.mockRejectedValue(new Error("offline"));
    await expect(fetchBettingUserLogsInRange("user-1", 1000, 2000)).rejects.toThrow("诊断日志查询失败");
  });

  it("batchUpdatePlayerDisplayNames uses unnest", async () => {
    await batchUpdatePlayerDisplayNames("user-1", [
      { playerId: 7, platformName: "A" },
      { playerId: 8, platformName: "B" },
    ]);
    expect(queryMock).toHaveBeenCalledOnce();
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toMatch(/unnest\(\$1::bigint\[\], \$2::text\[\]\)/);
    expect(params[0]).toEqual([7, 8]);
    expect(params[1]).toEqual(["A", "B"]);
    expect(params[3]).toBe("user-1");
  });

  it("batchSavePlayerAccountRecords uses unnest jsonb[]", async () => {
    await batchSavePlayerAccountRecords("user-1", [
      {
        accountId: 7,
        platformName: "OB-1",
        playerName: "u1",
        provider: "OB",
        venueMemberId: "610738",
        credit: 0,
        balance: 100,
        token: "x",
      },
    ]);
    expect(queryMock.mock.calls[0][0]).toBe("BEGIN");
    expect(queryMock.mock.calls.at(-1)[0]).toBe("COMMIT");
    const [sql, params] = queryMock.mock.calls.find(([sql]) => sql.includes("UPDATE players AS p"));
    expect(sql).toMatch(/\$9::jsonb\[\]/);
    expect(sql).toMatch(/venue_account_key/);
    // PF 守卫只认库内 p.provider（禁止 OR u.provider，避免伪造清 OB credit）
    expect(sql).toMatch(/lower\(p\.provider\) = 'predictfun'/);
    expect(sql).toMatch(/ELSE p\.total_balance/);
    expect(sql).not.toMatch(/OR lower\(u\.provider\) = 'predictfun'/);
    expect(sql).not.toMatch(/coalesce\(u\.provider,\s*p\.provider\)/);
    expect(params[0]).toEqual([7]);
    expect(params[11]).toBe("user-1");
    expect(params[8][0]).toMatchObject({ token: "x" });
  });

  it("saveAccountRecordsForOwner delegates to batch save", async () => {
    await saveAccountRecordsForOwner("user-1", [{ accountId: 7, provider: "OB", balance: 1 }]);
    expect(queryMock.mock.calls.some(([sql]) => /unnest\(/.test(sql))).toBe(true);
  });

  it("propagates SQL failures instead of confirming a zero-row save", async () => {
    queryMock.mockRejectedValueOnce(new Error("injected write failure"));
    await expect(saveAccountRecordsForOwner("user-1", [{ accountId: 7, provider: "OB" }]))
      .rejects.toThrow("injected write failure");
  });

  it("rejects incomplete UPDATE results", async () => {
    queryMock.mockImplementation(async sql => ({ rowCount: sql.includes("UPDATE players AS p") ? 0 : 1, rows: [] }));
    await expect(saveAccountRecordsForOwner("user-1", [{ accountId: 7, provider: "OB" }]))
      .rejects.toThrow("账号保存未全部确认");
    expect(queryMock.mock.calls.at(-1)[0]).toBe("ROLLBACK");
    expect(queryMock.mock.calls.some(([sql]) => sql === "COMMIT")).toBe(false);
  });
});
