import { describe, expect, it } from "vitest";
import * as logs from "./logs.js";

describe("user log parsing and summary compatibility", () => {
  it("retains object and array identity and JSON primitive values", () => {
    const row = { raw: true }, array = [];
    expect(logs.parseLogData(row)).toBe(row); expect(logs.parseLogData(array)).toBe(array);
    expect([null, undefined, "", "0", "false", "null", '"text"'].map(logs.parseLogData)).toEqual([null, null, null, 0, false, null, "text"]);
  });
  it("keeps invalid JSON as raw text and preserves second-conversion failures", () => {
    expect(logs.parseLogData(" bad ")).toEqual({ raw: " bad " });
    let calls = 0; const failure = new Error("stringify"), fn = () => {};
    fn.toString = () => { if (++calls === 1) return "invalid"; throw failure; };
    expect(() => logs.parseLogData(fn)).toThrow(failure); expect(calls).toBe(2);
  });
  it("keeps title classification precedence and raw truthiness", () => {
    expect(["请求盘口数据 下注 => 拒单", "下注 => 拒单", "拒单 补单入队", "补单入队 补单取消", "补单取消", "other", 0].map(logs.classifyLogTitle))
      .toEqual(["check", "bet", "reject", "makeup_queue", "makeup_cancel", "other", "other"]);
  });
  it("uses bracket provider before kind-specific and general data", () => {
    const data = { options: { type: "OB" }, result: { provider: "PB" }, provider: "RAY" };
    expect(logs.extractLogProvider("[IM] title", data, "check")).toBe("IM");
    expect(logs.extractLogProvider("title", data, "check")).toBe("OB");
    expect(logs.extractLogProvider("title", data, "bet")).toBe("PB");
    expect(logs.extractLogProvider("title", data, "other")).toBe("RAY");
    expect(logs.extractLogProvider(" title [IM]", null, "other")).toBe(null);
  });
  it("retains order-ID kind gating and reject-title fallback", () => {
    expect(logs.extractLogOrderId("", { result: { orderId: 123 } }, "bet")).toBe("123");
    expect(logs.extractLogOrderId("[PB] - ticket 拒单", { orderId: 0 }, "reject")).toBe("ticket");
    expect(logs.extractLogOrderId("[PB] - ticket 拒单", { orderId: "explicit" }, "reject")).toBe("explicit");
    expect(logs.extractLogOrderId("", { orderId: "raw" }, "other")).toBe(null);
  });
  it("keeps exact target case and whitespace-sensitive summary extraction", () => {
    expect(logs.extractLogTarget({ options: { target: "Home" } }, "check", " Away@2")).toBe("Home");
    expect(logs.extractLogTarget({ options: { target: "home" } }, "check", " Away@2")).toBe("Away");
    expect(logs.extractLogTarget(null, "bet", "Home@2")).toBe(null);
    expect(logs.extractLogTarget(null, "bet", " home@2")).toBe(null);
  });
  it("parses account labels with the original comma and trim rules", () => {
    expect(logs.extractLogAccountLabel("[OB]( 星空 , 4 ) trailing")).toEqual({ provider: "OB", platformName: "星空", playerName: "4", label: "OB · 星空 / 4" });
    expect(logs.extractLogAccountLabel(" [OB](星空,4)")).toBe(null);
    expect(logs.extractLogAccountLabel("[OB](,4)")).toBe(null);
  });
  it("sorts a copy, keeps stable equal-time order and retains log references", () => {
    const a = { id: 1, createAt: "20", kind: "bet" }, b = { id: 2, createAt: "10", kind: "check" }, c = { id: 3, createAt: "20", kind: "reject" }, input = [a, b, c];
    const result = logs.buildLogSegments(input);
    expect(result[0].logs).toEqual([b, a, c]); expect(result[0].logs[1]).toBe(a); expect(input).toEqual([a, b, c]);
  });
  it("splits each check and isolates queue/cancel orchestration events", () => {
    const input = ["check", "bet", "makeup_queue", "makeup_cancel", "reject", "check", "bet"].map((kind, id) => ({ id, createAt: id, kind }));
    expect(logs.buildLogSegments(input).map(segment => segment.logs.map(row => row.id))).toEqual([[0, 1], [2], [3], [4], [5, 6]]);
  });
  it("keeps nullish segment keys and raw provider/account references", () => {
    const provider = { raw: true }, accountLabel = { label: true }, result = logs.buildLogSegments([{ id: 0, createAt: 10, kind: "check", provider, accountLabel, loseOrder: "false" }])[0];
    expect(result.key).toBe("seg-0"); expect(result.provider).toBe(provider); expect(result.accountLabel).toBe(accountLabel); expect(result.isMakeUp).toBe(true);
  });
  it("keeps segment fallback metadata and appends other providers to the current round", () => {
    const rows = [{ createAt: 1, kind: "check", title: "[OB](星空,4)" }, { createAt: 2, kind: "bet", provider: "PB" }];
    expect(logs.buildLogSegments(rows)[0]).toMatchObject({ key: "seg-1", provider: "OB", accountLabel: "OB · 星空 / 4", logs: rows });
    expect(logs.buildLogSegments(null)).toEqual([]);
  });
  it("preserves malformed-container and null-row errors", () => {
    expect(() => logs.buildLogSegments({})).toThrow(TypeError);
    expect(() => logs.buildLogSegments([null, {}])).toThrow(TypeError);
  });
  it("retains every default summary field and excludes original raw payloads", () => {
    const id = { raw: true }, result = logs.summarizeUserLog({ id, create_at: "bad", title: "raw", data: { token: "synthetic", extra: true } });
    expect(result.id).toBe(id); expect(result.createAt).toBe(0); expect(result.summary).toBe("raw"); expect(result.related).toBe(true); expect(result.relationScore).toBe(0);
    expect(result.item).toBe(null); expect(result.matchedOrderId).toBe(null); expect(result).not.toHaveProperty("data"); expect(result).not.toHaveProperty("token");
    expect(Object.keys(result).sort()).toEqual(["id", "createAt", "title", "kind", "provider", "orderId", "target", "accountLabel", "loseOrder", "match", "bet", "item", "odds", "newOdds", "betMoney", "planBetMoney", "stakeExchange", "stakeRate", "stakeCurrency", "itemId", "matchId", "betId", "success", "message", "checkError", "requestAmount", "requestOdds", "related", "relationScore", "relationReason", "matchedOrderId", "linkId", "attemptType", "failedLegOdds", "failedPlatformLabel", "placedAt", "observedAt", "rejectDelayMs", "settlement", "observedStatus", "rejectReason", "summary"].sort());
  });
  it("retains check coercions, raw fields and check-error precedence", () => {
    const match = { raw: true }, result = logs.summarizeUserLog({ title: "请求盘口数据", data: { options: { type: "OB", match, target: "Home", odds: "0", newOdds: "1.9", betMoney: -1, loseOrder: "false", itemId: "explicit", stakeExchange: Infinity }, checkError: "error", response: { data: "ignored" } } });
    expect(result).toMatchObject({ match, odds: null, newOdds: 1.9, betMoney: -1, loseOrder: true, itemId: "explicit", stakeExchange: Infinity, checkError: "error" });
    expect(result.match).toBe(match); expect(result.summary).toContain("· error"); expect(result.summary).not.toContain("ignored");
  });
  it("uses the first truthy indexed request line in insertion order", () => {
    const result = logs.summarizeUserLog({ title: "请求盘口数据", data: { options: { itemId: "explicit" }, data: { other: "odd=9", "b[2]": "", "b[1]": "odd=2.1&a=100&oid=first", "b[0]": "odd=3&a=200&oid=second" } } });
    expect(result).toMatchObject({ requestOdds: 2.1, requestAmount: 100, itemId: "explicit" });
  });
  it("retains zero-to-null request values and request-ID fallback", () => {
    const result = logs.summarizeUserLog({ title: "请求盘口数据", data: { options: {}, data: { "b[0]": "odd=0&a=0&oid=fallback" } } });
    expect(result).toMatchObject({ requestOdds: null, requestAmount: null, itemId: "fallback" });
  });
  it("keeps bet success truthiness and raw messages alongside formatted request amounts", () => {
    const message = { raw: true }, result = logs.summarizeUserLog({ title: "下注 =>", data: { result: { provider: "OB", success: "false", message, link: "123", request: { "b[0]": "odd=2.5&a=-5&oid=ticket" } } } });
    expect(result).toMatchObject({ success: true, linkId: 123, odds: 2.5, betMoney: -5, itemId: "ticket" }); expect(result.message).toBe(message); expect(result.summary).toBe("OB 下注 成功 · 赔率2.5 · 金额-5 · [object Object]");
  });
  it("retains missing bet fields and direct-response check summaries", () => {
    expect(logs.summarizeUserLog({ title: "下注 =>", data: { result: {} } }).summary).toBe("undefined 下注 失败");
    expect(logs.summarizeUserLog({ title: "请求盘口数据", data: { options: {}, response: { data: "response" } } }).summary).toContain("· response");
  });
  it("keeps legacy rejection title and raw diagnostic fields", () => {
    const reason = { raw: true }, result = logs.summarizeUserLog({ title: "[PB] - ticket 拒单", data: { rejectReason: reason, target: "Away", betMoney: "100", loseOrder: "false", observedStatus: 3 } });
    expect(result.orderId).toBe("ticket"); expect(result.summary).toBe("[PB] - ticket 拒单"); expect(result.message).toBe(reason); expect(result.observedStatus).toBe(3); expect(result.loseOrder).toBe(true);
  });
  it("keeps all diagnostic rejection states and tenth-second rounding", () => {
    for (const [settlement, label] of [["unfilled", "确认拒单"], ["timeout", "仍待确认"], ["other", "确认成交"]]) {
      expect(logs.summarizeUserLog({ title: "拒单", data: { diagnosticVersion: 1, settlement, rejectDelayMs: 1250, rejectReason: "reason" } }).summary).toBe(`场馆 拒单检测 · ${label} · 间隔1.3秒 · reason`);
    }
  });
  it("retains queue fallback timestamps and raw failed-platform labels", () => {
    const failedPlatformLabel = { raw: true }, result = logs.summarizeUserLog({ create_at: "42", title: "补单入队", data: { target: "Home", betMoney: 0, odds: 0, observedAt: 0, failedPlatformLabel, failedLegOdds: 0 } });
    expect(result.observedAt).toBe(42); expect(result.attemptType).toBe("makeup_queue"); expect(result.failedPlatformLabel).toBe(failedPlatformLabel); expect(result.summary).toBe("补单入队 · Home · 锚腿 —@— · 失败腿 [object Object]@—");
  });
  it("retains cancellation defaults and exact target case", () => {
    const result = logs.summarizeUserLog({ create_at: 10, title: "补单取消", data: { target: "home", reason: "", betId: "bet" } });
    expect(result).toMatchObject({ target: null, betId: "bet", observedAt: 10, attemptType: "makeup_cancel", message: "锚腿确认拒单，补单队列已撤销" });
    expect(result.summary).toBe("补单取消 · 未知方向 · 锚腿确认拒单，补单队列已撤销");
  });
  it("preserves getter failure identity and does not mutate source options", () => {
    const failure = new Error("getter"), options = { type: "OB", target: "Home", odds: "2", betMoney: "10" }, row = { title: "请求盘口数据", data: { options } };
    logs.summarizeUserLog(row); expect(options).toEqual({ type: "OB", target: "Home", odds: "2", betMoney: "10" });
    expect(() => logs.summarizeUserLog({ get title() { throw failure; } })).toThrow(failure);
  });
});
