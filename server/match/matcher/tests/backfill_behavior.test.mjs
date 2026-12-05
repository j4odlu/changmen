import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ write: vi.fn() }));
vi.mock("@changmen/db", () => ({ DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000, setPlatformMatchId: mocks.write }));
import { sourceIdsToBackfill, backfillPlatformMatchIdsForIdMerges as backfill } from "../ops/backfill_platform_match_ids.ts";

const originalFlag = process.env.COMPOSER_PB_ROTNUM_COLLAPSE;
const row = (id, extra = {}) => ({ SourceMatchID: id, RotNum: "42", SourceGameID: "3", Home: "Alpha", Away: "Beta", ...extra });
const matches = () => ({ PB: { p: row("p"), s: row("s"), duplicate: row("s") } });
beforeEach(() => {
  process.env.COMPOSER_PB_ROTNUM_COLLAPSE = "1";
  mocks.write.mockReset().mockResolvedValue({ updated: true, skipped: false, conflict: false });
});
afterEach(() => {
  vi.restoreAllMocks();
  if (originalFlag === undefined) delete process.env.COMPOSER_PB_ROTNUM_COLLAPSE; else process.env.COMPOSER_PB_ROTNUM_COLLAPSE = originalFlag;
});

describe("platform binding backfill behavior preserved during TS migration", () => {
  it("returns zero counts for missing or empty batches without writing", async () => {
    for (const rows of [undefined, null, []]) assert.deepEqual(await backfill(rows), { updated: 0, skipped: 0, conflicts: 0 });
    assert.equal(mocks.write.mock.calls.length, 0);
  });

  it("preserves platform enumeration order and String conversion without filtering scalar IDs", () => {
    assert.deepEqual(sourceIdsToBackfill({ Matchs: { OB: 0, RAY: null, IA: undefined, PM: " x " } }, {}), [
      { plat: "OB", srcId: "0" }, { plat: "RAY", srcId: "null" }, { plat: "IA", srcId: "undefined" }, { plat: "PM", srcId: " x " },
    ]);
    assert.deepEqual(sourceIdsToBackfill({}, {}), []);
  });

  it("includes PB siblings once in their existing order", () => {
    assert.deepEqual(sourceIdsToBackfill({ Matchs: { OB: "o", PB: "p", RAY: "r" } }, matches()), [
      { plat: "OB", srcId: "o" }, { plat: "PB", srcId: "p" }, { plat: "PB", srcId: "s" }, { plat: "RAY", srcId: "r" },
    ]);
  });

  it("only trimmed flag zero disables PB expansion", () => {
    for (const flag of ["0", " 0 "]) {
      process.env.COMPOSER_PB_ROTNUM_COLLAPSE = flag;
      assert.equal(sourceIdsToBackfill({ Matchs: { PB: "p" } }, matches()).length, 1);
    }
    for (const flag of ["", "false", "00", "1"]) {
      process.env.COMPOSER_PB_ROTNUM_COLLAPSE = flag;
      assert.equal(sourceIdsToBackfill({ Matchs: { PB: "p" } }, matches()).length, 2);
    }
  });

  it("excludes different games, teams, rotations and Kills siblings", () => {
    const snapshot = { PB: { p: row("p"), game: row("game", { SourceGameID: "different" }), team: row("team", { Home: "Other" }), rot: row("rot", { RotNum: "43" }), kills: row("kills", { Home: "Alpha (Kills)" }), ok: row("ok", { Home: "Beta", Away: "Alpha" }) } };
    assert.deepEqual(sourceIdsToBackfill({ Matchs: { PB: "p" } }, snapshot).map(item => item.srcId), ["p", "ok"]);
  });

  it("always writes onlyIfNull without requesting a forced overwrite", async () => {
    await backfill([{ ID: "7", Matchs: { OB: "o", PB: "p" } }], matches());
    assert.deepEqual(mocks.write.mock.calls, [
      ["OB", "o", 7, { onlyIfNull: true }], ["PB", "p", 7, { onlyIfNull: true }], ["PB", "s", 7, { onlyIfNull: true }],
    ]);
  });

  it("preserves finite numeric coercion including zero, negatives and fractional IDs", async () => {
    const ids = ["7", 0, -1, 1.5, null, "", false, NaN, Infinity, "bad", undefined];
    await backfill(ids.map(ID => ({ ID, Matchs: { OB: "o" } })));
    assert.deepEqual(mocks.write.mock.calls.map(call => call[2]), [7, 0, -1, 1.5, 0, 0, 0]);
  });

  it("keeps conflict, updated, skipped counter priority and conflict warnings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.write.mockResolvedValueOnce({ conflict: true, updated: true, skipped: true })
      .mockResolvedValueOnce({ updated: true, skipped: true })
      .mockResolvedValueOnce({ skipped: true }).mockResolvedValueOnce({});
    const result = await backfill([{ ID: 7, Matchs: { OB: "o", RAY: "r", IA: "i", PM: "m" } }]);
    assert.deepEqual(result, { updated: 1, skipped: 1, conflicts: 1 });
    assert.deepEqual(warn.mock.calls, [["[matchMerge] platform_matches OB:o 已有其他 match_id，跳过回写 7"]]);
  });

  it("deduplicates within a row without dropping later client rows", async () => {
    const result = await backfill([{ ID: 1, Matchs: { PB: "p" } }, { ID: 2, Matchs: { PB: "p" } }], matches());
    assert.equal(result.updated, 4);
    assert.deepEqual(mocks.write.mock.calls.map(call => [call[1], call[2]]), [["p", 1], ["s", 1], ["p", 2], ["s", 2]]);
  });

  it("awaits each write before invoking the next one", async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    mocks.write.mockImplementationOnce(() => gate);
    const pending = backfill([{ ID: 7, Matchs: { OB: "o", RAY: "r" } }]);
    assert.equal(mocks.write.mock.calls.length, 1);
    await Promise.resolve();
    assert.equal(mocks.write.mock.calls.length, 1);
    release({ updated: true });
    assert.equal((await pending).updated, 2);
    assert.equal(mocks.write.mock.calls.length, 2);
  });

  it("propagates rejection identity and stops later writes", async () => {
    const failure = Error("DB fixture failure");
    mocks.write.mockRejectedValueOnce(failure);
    await assert.rejects(backfill([{ ID: 7, Matchs: { OB: "o", RAY: "r" } }, { ID: 8, Matchs: { IA: "i" } }]), error => error === failure);
    assert.equal(mocks.write.mock.calls.length, 1);
  });

  it("preserves malformed result errors and stops the batch", async () => {
    mocks.write.mockResolvedValueOnce(null);
    await assert.rejects(backfill([{ ID: 7, Matchs: { OB: "o", RAY: "r" } }]), TypeError);
    assert.equal(mocks.write.mock.calls.length, 1);
  });

  it("reads row IDs before source maps and propagates getter failures", async () => {
    const reads = [];
    const cm = { get ID() { reads.push("ID"); return 7; }, get Matchs() { reads.push("Matchs"); throw Error("source fixture"); } };
    await assert.rejects(backfill([cm]), /source fixture/);
    assert.deepEqual(reads, ["ID", "Matchs"]);
    assert.equal(mocks.write.mock.calls.length, 0);
  });

  it("does not mutate frozen client rows or source snapshots", async () => {
    const cm = Object.freeze({ ID: 7, Matchs: Object.freeze({ PB: "p" }) });
    const snapshot = Object.freeze({ PB: Object.freeze({ p: Object.freeze(row("p")), s: Object.freeze(row("s")) }) });
    assert.deepEqual(await backfill(Object.freeze([cm]), snapshot), { updated: 2, skipped: 0, conflicts: 0 });
    assert.deepEqual(cm.Matchs, { PB: "p" });
  });
});
