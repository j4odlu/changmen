import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getEsportRequestTimingSnapshot,
  recordEsportRequest,
  resetEsportRequestTimingForTest,
} from "./esport_request_timing.js";

afterEach(() => { vi.restoreAllMocks(); resetEsportRequestTimingForTest(); });

describe("esport_request_timing", () => {
  it("records last delay and slow recent entries", () => {
    resetEsportRequestTimingForTest();
    recordEsportRequest("Client_GetMatchs", 120);
    recordEsportRequest("Client_GetOrders", 2100);

    const snap = getEsportRequestTimingSnapshot();
    expect(snap.counter).toBe(2);
    expect(snap.lastDelayMs).toBe(2100);
    expect(snap.lastAction).toBe("Client_GetOrders");
    expect(snap.slowRecent).toHaveLength(1);
    expect(snap.slowRecent[0].action).toBe("Client_GetOrders");
    expect(snap.byAction.find(a => a.action === "Client_GetOrders")?.maxMs).toBe(2100);
  });

  it("rounds before the slow threshold and preserves newest-first truncation", () => {
    resetEsportRequestTimingForTest();
    vi.spyOn(Date, "now").mockReturnValue(100);
    recordEsportRequest("fast", 499.49);
    recordEsportRequest("threshold", 499.5);
    expect(getEsportRequestTimingSnapshot().slowRecent.map(row => row.action)).toEqual(["threshold"]);
    for (let index = 0; index < 20; index++) recordEsportRequest("slow-" + index, 500 + index);
    const snap = getEsportRequestTimingSnapshot();
    expect(snap.counter).toBe(22);
    expect(snap.slowRecent).toHaveLength(15);
    expect(snap.slowRecent[0]).toEqual({ action: "slow-19", durationMs: 519, at: 100 });
    expect(snap.slowRecent.at(-1).action).toBe("slow-5");
  });

  it("sorts by maximum then latest sample, preserving insertion order for ties", () => {
    resetEsportRequestTimingForTest();
    const clock = vi.spyOn(Date, "now").mockReturnValue(10);
    recordEsportRequest("tie-first", 600);
    recordEsportRequest("tie-second", 600);
    clock.mockReturnValue(11);
    recordEsportRequest("newer", 600);
    recordEsportRequest("maximum", 900);
    expect(getEsportRequestTimingSnapshot().byAction.map(row => row.action)).toEqual(["maximum", "newer", "tie-first", "tie-second"]);
    for (let index = 0; index < 20; index++) recordEsportRequest("tail-" + index, index);
    expect(getEsportRequestTimingSnapshot().byAction).toHaveLength(16);
  });

  it("aggregates normalized action names and returns mutable isolated copies", () => {
    resetEsportRequestTimingForTest();
    vi.spyOn(Date, "now").mockReturnValue(17);
    recordEsportRequest("  same  ", 500);
    recordEsportRequest("same", 1001);
    recordEsportRequest(" ", -5);
    const snap = getEsportRequestTimingSnapshot();
    expect(snap.byAction[0]).toEqual({ action: "same", count: 2, avgMs: 751, maxMs: 1001, lastMs: 1001, lastAt: 17 });
    expect(snap.lastAction).toBe("unknown");
    expect(snap.lastDelayMs).toBe(0);
    snap.slowRecent[0].action = "changed";
    snap.byAction[0].count = 0;
    snap.slowRecent.length = 0;
    snap.byAction.length = 0;
    const next = getEsportRequestTimingSnapshot();
    expect(next.slowRecent[0].action).toBe("same");
    expect(next.byAction[0].count).toBe(2);
  });

  it("preserves non-finite number behavior and resets every statistic", () => {
    resetEsportRequestTimingForTest();
    recordEsportRequest("bad", NaN);
    recordEsportRequest("infinite", Infinity);
    const snap = getEsportRequestTimingSnapshot();
    expect(Number.isNaN(snap.byAction.find(row => row.action === "bad").avgMs)).toBe(true);
    expect(snap.lastDelayMs).toBe(Infinity);
    expect(snap.slowRecent[0].durationMs).toBe(Infinity);
    resetEsportRequestTimingForTest();
    expect(getEsportRequestTimingSnapshot()).toEqual({ counter: 0, lastDelayMs: 0, lastAction: "", lastAt: 0, slowRecent: [], byAction: [] });
  });

  it("keeps conversion failures ahead of the clock and counter mutation", () => {
    resetEsportRequestTimingForTest();
    const trace = [], clock = vi.spyOn(Date, "now").mockImplementation(() => { trace.push("clock"); return 1; });
    const action = { [Symbol.toPrimitive]() { trace.push("action"); return "request"; } };
    const duration = { [Symbol.toPrimitive]() { trace.push("duration"); throw new Error("bad duration"); } };
    expect(() => recordEsportRequest(action, duration)).toThrow("bad duration");
    expect(trace).toEqual(["action", "duration"]);
    expect(clock).not.toHaveBeenCalled();
    expect(getEsportRequestTimingSnapshot().counter).toBe(0);
  });
});
