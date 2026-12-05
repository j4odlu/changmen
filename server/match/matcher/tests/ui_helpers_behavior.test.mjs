import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
import { logMatcherApiErr, logMatcherApiOk, logMatcherApiWarn } from "../ui/matcher_api_log.ts";
import { formatPmMatchStatus } from "../ui/pm_match_status.ts";
beforeEach(() => { for (const name of ["log", "warn", "error"]) vi.spyOn(console, name).mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());
const output = name => console[name].mock.calls.map(args => args[0]);
it("prefers nonempty logLines over summary and detail without flattening", () => {
  assert.equal(logMatcherApiOk("/link", { logLines: [" alpha\n beta ", ""], summary: "summary", detail: "detail" }), undefined);
  assert.deepEqual(output("log"), ["[matcher] /link ok", "[matcher]    alpha\n beta ", "[matcher]   "]);
});
it("falls back from empty or non-array lines to summary then detail", () => {
  logMatcherApiOk("/a", { logLines: [], summary: "summary", detail: "detail" }); logMatcherApiOk("/b", { logLines: "ignored", summary: 0, detail: "detail" });
  assert.deepEqual(output("log"), ["[matcher] /a ok", "[matcher]   summary", "[matcher] /b ok", "[matcher]   detail"]);
});
it("keeps zero merge counts and nullish matchMerge precedence over rebuild", () => {
  logMatcherApiOk("/a", { matchMerge: { matchCount: 0 }, rebuild: { matchCount: 7 } }); logMatcherApiOk("/b", { matchMerge: null, rebuild: { matchCount: 3 } }); logMatcherApiOk("/c", { matchMerge: {}, rebuild: { matchCount: 9 } });
  assert.deepEqual(output("log"), ["[matcher] /a ok", "[matcher]   matchMerge 完成 · client_matches 0 场", "[matcher] /b ok", "[matcher]   matchMerge 完成 · client_matches 3 场", "[matcher] /c ok", "[matcher]   (无附加详情)"]);
});
it("prints the no-detail line for missing and falsy detail fields", () => {
  logMatcherApiOk("/a", null); logMatcherApiOk("/b", { summary: false, detail: 0 }); assert.equal(output("log").filter(line => line.endsWith("(无附加详情)")).length, 2);
});
it("does not flatten multiline success summaries", () => {
  logMatcherApiOk("/a", { summary: " first\n second " }); assert.equal(output("log")[1], "[matcher]    first\n second ");
});
it("trims and removes empty warning lines while honoring a supplied label", () => {
  logMatcherApiWarn("/a", { message: " first \r\n\n second " }, "ignored"); assert.deepEqual(output("warn"), ["[matcher] /a ignored", "[matcher]   first", "[matcher]   second"]);
});
it("uses skip by default and preserves an explicit empty warning label", () => {
  logMatcherApiWarn("/a", "message"); logMatcherApiWarn("/b", null, ""); assert.deepEqual(output("warn"), ["[matcher] /a skip", "[matcher]   message", "[matcher] /b "]);
});
it("uses the original error when its message is falsy", () => {
  logMatcherApiErr("/a", { message: "", toString() { return "fallback\nnext"; } }); assert.deepEqual(output("error"), ["[matcher] /a error", "[matcher]   fallback", "[matcher]   next"]);
});
it("drops primitive falsy error content while retaining the header", () => {
  for (const value of [undefined, null, false, 0, NaN, ""]) logMatcherApiErr("/a", value); assert.deepEqual(output("error"), Array(6).fill("[matcher] /a error"));
});
it("retains repeated logLines reads and the custom iterator", () => {
  let reads = 0, iterated = 0; const lines = ["x"]; lines[Symbol.iterator] = function* () { iterated++; yield "custom"; };
  logMatcherApiOk("/a", { get logLines() { reads++; return lines; } }); assert.equal(reads, 3); assert.equal(iterated, 1); assert.equal(output("log")[1], "[matcher]   custom");
});
it("keeps a logged header when subsequent line coercion throws", () => {
  const marker = Error("coercion"); assert.throws(() => logMatcherApiOk("/a", { logLines: [{ toString() { throw marker; } }] }), error => error === marker); assert.deepEqual(output("log"), ["[matcher] /a ok"]);
});
it("propagates message getter failure before printing an error header", () => {
  const marker = Error("message"); assert.throws(() => logMatcherApiErr("/a", { get message() { throw marker; } }), error => error === marker); assert.deepEqual(output("error"), []);
});
it("propagates console failure at the original output boundary", () => {
  const marker = Error("console"); console.log.mockImplementationOnce(() => { throw marker; }); assert.throws(() => logMatcherApiOk("/a", { summary: "detail" }), error => error === marker); assert.equal(console.log.mock.calls.length, 1);
});
it("uses unknown for absent state without inferring from period or scores", () => {
  for (const input of [undefined, null, {}, { period: "2/3", currentMap: 2, mapScore: { home: 1, away: 0 } }]) assert.deepEqual(formatPmMatchStatus(input), { label: "状态待更新", kind: "unknown" });
});
it("gives postponed and canceled precedence over ended and live flags", () => {
  assert.deepEqual(formatPmMatchStatus({ status: " POSTPONED ", ended: true, live: true }), { label: "延期", kind: "postponed" }); assert.deepEqual(formatPmMatchStatus({ status: "Cancelled", ended: true }), { label: "已取消", kind: "canceled" });
});
it("gives ended precedence over suspension and other intermediate states", () => {
  assert.deepEqual(formatPmMatchStatus({ status: "suspended", ended: true, live: true, scoreRaw: "3-2", mapScore: { home: 3, away: 2 } }), { label: "已结束 · 最终大比分3–2", kind: "finished" });
});
it("keeps official suspended, delayed, forfeit and notnecessary states ahead of live", () => {
  for (const [status, label] of [["suspended", "暂停"], ["delayed", "延迟"], ["forfeit", "弃权"], ["notnecessary", "无需进行"]]) assert.deepEqual(formatPmMatchStatus({ status, live: true }), { label, kind: status });
});
it("recognizes finished aliases and pending aliases", () => {
  for (const status of ["finished", "final", "F/OT"]) assert.equal(formatPmMatchStatus({ status }).kind, "finished"); for (const status of ["scheduled", "not_started"]) assert.deepEqual(formatPmMatchStatus({ status }), { label: "未开赛", kind: "pending" });
});
it("prioritizes a valid period over currentMap and BO", () => {
  assert.equal(formatPmMatchStatus({ live: true, period: " 02/03 ", currentMap: 5, bo: 5 }).label, "进行中 · 地图02/03");
});
it("uses numeric integer currentMap and BO after an invalid period", () => {
  assert.equal(formatPmMatchStatus({ live: true, period: "4/3", currentMap: 2, bo: 3 }).label, "进行中 · 地图2/3"); assert.equal(formatPmMatchStatus({ live: true, currentMap: 2, bo: "3" }).label, "进行中 · 地图2"); assert.equal(formatPmMatchStatus({ live: true, period: "Q4", currentMap: "2" }).label, "进行中 · 阶段Q4");
});
it("requires raw score evidence and numeric integer nonnegative map scores", () => {
  for (const snapshot of [{ mapScore: { home: 0, away: 0 } }, { scoreRaw: "bad", mapScore: { home: 1, away: 0 } }, { scoreRaw: "1-0", mapScore: { home: "1", away: 0 } }, { scoreRaw: "1-0", mapScore: { home: -1, away: 0 } }]) assert.equal(formatPmMatchStatus({ live: true, ...snapshot }).label, "进行中");
});
it("uses the second pipe-delimited score part without reconciling its digits", () => {
  assert.equal(formatPmMatchStatus({ live: true, scoreRaw: "8-5|1-0|Bo3", mapScore: { home: 2, away: 1 } }).label, "进行中 · 大比分2–1");
});
it("formats numeric elapsed values and keeps nonnumeric text", () => {
  for (const [elapsed, text] of [[0, "0:00"], ["89", "1:29"], ["00120", "2:00"], ["12:34", "12:34"], ["-1", "-1"]]) assert.equal(formatPmMatchStatus({ live: true, elapsed }).label, `进行中 · 已进行${text}`);
});
it("omits blank and overflowing numeric elapsed values", () => {
  for (const elapsed of [undefined, null, " ", "9".repeat(400)]) assert.equal(formatPmMatchStatus({ live: true, elapsed }).label, "进行中");
});
it("retains repeated score getter reads without mutating a frozen snapshot", () => {
  let reads = 0; const score = Object.freeze({ get home() { reads++; return 1; }, away: 0 }); const snapshot = Object.freeze({ live: true, scoreRaw: "1-0", mapScore: score }); assert.equal(formatPmMatchStatus(snapshot).label, "进行中 · 大比分1–0"); assert.equal(reads, 3);
});
it("propagates a status coercion error before reading live fields", () => {
  const marker = Error("status"); let reads = 0; assert.throws(() => formatPmMatchStatus({ status: { toString() { throw marker; } }, get live() { reads++; return true; } }), error => error === marker); assert.equal(reads, 0);
});
