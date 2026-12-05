import { beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVATION_TITLE } from "@changmen/shared/order_observation";
import { saveObservationBatch, summarizeOrderObservations } from "./order_observation.js";
const h = vi.hoisted(() => ({ insert: vi.fn() }));
vi.mock("@changmen/db", () => ({ insertOrderObservations: h.insert }));
const event = changes => ({ version: 1, ownerUserId: "owner", eventId: "event-001", kind: "precheck_started", occurredAt: 1000, sequence: 1, linkId: 123, attemptId: "attempt-one", executionId: "execution-one", provider: "Polymarket", accountId: 7, ...changes });
const body = events => ({ title: OBSERVATION_TITLE, data: JSON.stringify({ ownerUserId: "owner", events }) });
const query = events => ({ status: "available", events, truncated: false });
beforeEach(() => { h.insert.mockReset().mockResolvedValue(["event-001"]); });
describe("observation write boundary compatibility", () => {
  it("does not read batch data for an ordinary log", async () => {
    expect(await saveObservationBatch({ title: "ordinary", get data() { throw Error("not observation"); } }, "owner")).toBeNull(); expect(h.insert).not.toHaveBeenCalled();
  });
  it("keeps the title getter outside the write error catch", async () => {
    const failure = Error("synthetic title getter"); await expect(saveObservationBatch({ get title() { throw failure; } }, "owner")).rejects.toBe(failure); expect(h.insert).not.toHaveBeenCalled();
  });
  it("turns batch data getter errors into the existing write failure", async () => {
    expect(await saveObservationBatch({ title: OBSERVATION_TITLE, get data() { throw Error("synthetic data getter"); } }, "owner")).toEqual({ ok: false, msg: "旁路观察写入失败" });
  });
  it.each([undefined, null, {}, [], 0, false, "broken", "null", "[]", "0", "false"])("rejects malformed batch data without a write: %j", async data => {
    expect(await saveObservationBatch({ title: OBSERVATION_TITLE, data }, "owner")).toEqual({ ok: false, msg: "旁路观察写入失败" }); expect(h.insert).not.toHaveBeenCalled();
  });
  it.each([[], [null], [{ bad: true }], [event(), event()], Array.from({ length: 33 }, (_, i) => event({ eventId: `event-${i.toString().padStart(3, "0")}` }))])("rejects invalid count, events or duplicate IDs", async events => {
    expect((await saveObservationBatch(body(events), "owner")).ok).toBe(false); expect(h.insert).not.toHaveBeenCalled();
  });
  it("rejects a different batch or event owner before writing", async () => {
    expect((await saveObservationBatch(body([event()]), "other-owner")).ok).toBe(false);
    expect((await saveObservationBatch(body([event({ ownerUserId: "other-owner" })]), "owner")).ok).toBe(false); expect(h.insert).not.toHaveBeenCalled();
  });
  it("keeps the inclusive batch size and string length limits", async () => {
    const events = Array.from({ length: 32 }, (_, i) => event({ eventId: `event-${i.toString().padStart(3, "0")}` }));
    const original = body(events); original.data += " ".repeat(64000 - original.data.length);
    expect((await saveObservationBatch(original, "owner")).ok).toBe(true); expect(h.insert.mock.calls[0][1]).toHaveLength(32);
    h.insert.mockClear(); expect((await saveObservationBatch({ ...original, data: original.data + " " }, "owner")).ok).toBe(false); expect(h.insert).not.toHaveBeenCalled();
  });
  it("normalizes the complete batch before one user-scoped write and drops private fields", async () => {
    const events = [event({ token: "private", request: { credential: "private" }, config: {} }), event({ eventId: "event-002", sequence: 2, kind: "submission_started" })];
    await saveObservationBatch(Object.freeze(body(events)), "owner"); expect(h.insert).toHaveBeenCalledOnce(); const [owner, saved] = h.insert.mock.calls[0]; expect(owner).toBe("owner"); expect(saved).toHaveLength(2); expect(saved[0]).not.toHaveProperty("token"); expect(saved[0]).not.toHaveProperty("request"); expect(saved[0]).not.toHaveProperty("config"); expect(events[0].token).toBe("private");
  });
  it("waits for successful insertion and preserves the accepted value reference", async () => {
    let done; const pending = new Promise(resolve => { done = resolve; }), accepted = Object.freeze(["event-001"]); let settled = false;
    h.insert.mockReturnValue(pending); const saving = saveObservationBatch(body([event()]), "owner").then(value => { settled = true; return value; });
    await Promise.resolve(); expect(settled).toBe(false); done(accepted); const result = await saving; expect(result.ok).toBe(true); expect(result.info.accepted).toBe(accepted);
  });
  it.each([undefined, null, false, 0, { marker: true }])("does not invent or normalize DB acknowledgment values: %j", async accepted => {
    h.insert.mockResolvedValue(accepted); const result = await saveObservationBatch(body([event()]), "owner"); expect(result.info.accepted).toBe(accepted);
  });
  it("keeps insertion failures inside the existing generic response", async () => {
    h.insert.mockRejectedValue(Error("synthetic DB failure")); expect(await saveObservationBatch(body([event()]), "owner")).toEqual({ ok: false, msg: "旁路观察写入失败" });
  });
});
describe("observation evidence compatibility", () => {
  it("preserves unavailability metadata without reading events", () => {
    const marker = {}, input = { status: "unavailable", marker, queues: "raw", get events() { return undefined; } }; const result = summarizeOrderObservations(input);
    expect(result.marker).toBe(marker); expect(result.queues).toBe("raw"); expect(result.attempts).toEqual([]); expect(result.issues).toEqual(["旁路事件不可用，保留原诊断"]);
  });
  it("sorts fresh attempt arrays while preserving event and input array references", () => {
    const first = Object.freeze(event({ eventId: "event-002", sequence: 1 })), second = Object.freeze(event({ eventId: "event-001", sequence: 1 })), events = Object.freeze([first, second]), input = Object.freeze(query(events));
    const result = summarizeOrderObservations(input); expect(result.events).toBe(events); expect(result.attempts[0].events).toEqual([second, first]); expect(result.attempts[0].events[0]).toBe(second); expect(events[0]).toBe(first); expect(result.attempts[0].findings).toContain("事件序号缺失或冲突");
  });
  it.each(["ownerUserId", "executionId", "provider", "accountId", "target"])("keeps %s identity conflicts separate from progress decisions", key => {
    const events = [event({ [key]: "first" }), event({ eventId: "event-002", sequence: 2, [key]: "second", kind: "submission_result", outcome: "accepted", observedStatus: "delayed" })];
    const result = summarizeOrderObservations(query(events)); expect(result.attempts[0].progress).toEqual({}); expect(result.attempts[0].confirmation).toBeUndefined(); expect(result.attempts[0].events).toHaveLength(2);
  });
  it("retains raw Link comparisons rather than coercing conflict identities", () => {
    const result = summarizeOrderObservations(query([event({ linkId: "123" }), event({ eventId: "event-002", sequence: 2, linkId: 123 })])); expect(result.attempts[0].progress).toEqual({}); expect(result.attempts[0].findings).toContain("同一尝试出现多个非零 Link，关联存在冲突");
  });
  it("deduplicates issue text and excludes transport gaps from business attempt sequences", () => {
    const result = summarizeOrderObservations({ ...query([event(), event({ kind: "transport_gap" }), event({ kind: "transport_gap" })]), truncated: true });
    expect(result.issues).toEqual(["旁路事件已截断", "客户端报告观察事件丢失"]); expect(result.attempts[0].events).toHaveLength(1);
  });
  it.each(["queue_removed", "queue_canceled", "queue_replaced", "submission_started"])("keeps %s as a queue closure observation", kind => {
    const result = summarizeOrderObservations(query([event({ kind: "queue_created", queueId: "q1" }), event({ kind, queueId: "q1", eventId: "event-002", sequence: 2 })])); expect(result.queues[0].findings).toEqual([]);
  });
  it("retains queue insertion order and raw event references", () => {
    const events = [event({ queueId: "q2" }), event({ queueId: "q1", eventId: "event-002", sequence: 2 })]; const result = summarizeOrderObservations(query(events));
    expect(result.queues.map(queue => queue.queueId)).toEqual(["q2", "q1"]); expect(result.queues[0].events[0]).toBe(events[0]); expect(result.queues[0].findings).toEqual(["缺少队列创建事件", "队列已创建，尚未观察到执行或关闭事件"]);
  });
  it("only pairs execution end events with the exact original execution ID", () => {
    const result = summarizeOrderObservations(query([event({ kind: "execution_started" }), event({ kind: "execution_finished", executionId: "other", eventId: "event-002", sequence: 2 })])); expect(result.issues).toContain("缺少编排结束记录，不能判断执行是否仍在进行");
  });
  it("keeps PM accepted-but-delayed evidence pending without mutating order records", () => {
    const record = Object.freeze({ orderId: "o1", provider: "Polymarket", accountId: 7, linkId: 123, status: "Pending", shares: 10 }), input = query([event({ kind: "submission_result", orderId: "o1", outcome: "accepted", observedStatus: "delayed" })]);
    const result = summarizeOrderObservations(input, Object.freeze([record])); expect(result.attempts[0].confirmation).toMatchObject({ label: "订单待确认", tone: "pending" }); expect(record.status).toBe("Pending"); expect(result.mode).toBe("shadow"); expect(h.insert).not.toHaveBeenCalled();
  });
  it("retains the original exception for a malformed same-sequence event ID", () => {
    const failure = Error("synthetic localeCompare"); expect(() => summarizeOrderObservations(query([event(), event({ eventId: { localeCompare() { throw failure; } } })]))).toThrow(failure);
  });
});
