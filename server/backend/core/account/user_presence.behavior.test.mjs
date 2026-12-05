import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ available: true, persist: vi.fn(), read: vi.fn() }));
vi.mock("@changmen/db/profile_metadata.js", () => ({ hasProfileMetadataStorage: () => h.available, persistUserPresence: h.persist }));
vi.mock("@changmen/storage/json_file_store", () => ({ readJsonFile: h.read }));
let presence;
beforeEach(async () => { vi.resetModules(); vi.resetAllMocks(); vi.useFakeTimers(); vi.setSystemTime(1000); h.available = true; h.persist.mockResolvedValue(true); h.read.mockReturnValue({}); presence = await import("./user_presence.js"); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("presence cache, debounce and legacy import behavior", () => {
  it("keeps raw truthiness before normalized IDs, including a truthy blank ID", () => {
    for (const id of [undefined, null, false, 0, ""]) presence.touchUserPresence(id); expect(vi.getTimerCount()).toBe(0);
    presence.touchUserPresence(" "); expect(presence.getUserLastActiveAt("")).toBe(1000); expect(presence.getOnlineUserIdSet().has("")).toBe(true);
    presence.touchUserPresence(" OWNER "); expect(presence.getUserLastActiveAt("owner")).toBe(1000); expect(vi.getTimerCount()).toBe(1);
  });
  it("retains exact online expiry, future timestamps and fresh returned Sets", () => {
    presence.touchUserPresence("owner"); expect(presence.isUserOnline("OWNER", 1000 + presence.ONLINE_WINDOW_MS - 1)).toBe(true); expect(presence.isUserOnline("owner", 1000 + presence.ONLINE_WINDOW_MS)).toBe(false); expect(presence.isUserOnline("owner", 0)).toBe(true);
    const first = presence.getOnlineUserIdSet(); first.clear(); expect(presence.getOnlineUserIdSet().has("owner")).toBe(true);
  });
  it("preserves the existing zero/negative timestamp difference between online Sets and predicates", () => {
    vi.setSystemTime(0); presence.touchUserPresence("zero"); expect(presence.getOnlineUserIdSet(1).has("zero")).toBe(true); expect(presence.isUserOnline("zero", 1)).toBe(false);
    vi.setSystemTime(-10); presence.touchUserPresence("negative"); expect(presence.getUserLastActiveAt("negative")).toBe(-10); expect(presence.getOnlineUserIdSet(1).has("negative")).toBe(true); expect(presence.isUserOnline("negative", 1)).toBe(false);
  });
  it("merges profile and memory timestamps without accepting array/primitive preferences", () => {
    presence.touchUserPresence("owner"); expect(presence.resolvePresenceState("owner", { preferences: { lastActiveAt: "2000" } }, 2001)).toEqual({ lastActiveAt: 2000, isOnline: 1 });
    for (const preferences of [[], "legacy", null, false]) expect(presence.resolvePresenceState("owner", { preferences }, 2001)).toEqual({ lastActiveAt: 1000, isOnline: 1 });
    expect(presence.resolvePresenceState("absent", { preferences: { lastActiveAt: "Infinity" } })).toEqual({ lastActiveAt: Infinity, isOnline: 1 });
  });
  it("does not extend the first timer and flushes latest values once in insertion order", async () => {
    presence.touchUserPresence("B"); presence.touchUserPresence("a"); await vi.advanceTimersByTimeAsync(30_000); presence.touchUserPresence("b"); await vi.advanceTimersByTimeAsync(29_999); expect(h.persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1); expect(h.persist.mock.calls).toEqual([["b", 31_000, 61_000], ["a", 1000, 61_000]]); expect(vi.getTimerCount()).toBe(0);
  });
  it("clears dirty state before missing-storage checks and does not retry automatically", async () => {
    h.available = false; presence.touchUserPresence("a"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).not.toHaveBeenCalled(); h.available = true; await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).not.toHaveBeenCalled();
    presence.touchUserPresence("b"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).toHaveBeenCalledExactlyOnceWith("b", 121_000, 181_000); expect(presence.getUserLastActiveAt("a")).toBe(1000);
  });
  it("keeps memory on write errors, ignores false updates and continues the same batch", async () => {
    h.persist.mockRejectedValueOnce(Error("a")).mockResolvedValueOnce(false); presence.touchUserPresence("a"); presence.touchUserPresence("b"); presence.touchUserPresence("c"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).toHaveBeenCalledTimes(3);
    for (const id of ["a", "b", "c"]) expect(presence.isUserOnline(id)).toBe(true); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).toHaveBeenCalledTimes(3);
  });
  it("reads each row's current timestamp during an in-flight sequential flush and allows a new timer", async () => {
    let release; h.persist.mockReturnValueOnce(new Promise(resolve => { release = resolve; })); presence.touchUserPresence("a"); presence.touchUserPresence("b"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).toHaveBeenCalledTimes(1);
    vi.setSystemTime(61_010); presence.touchUserPresence("b"); expect(vi.getTimerCount()).toBe(1); release(true); await Promise.resolve(); await Promise.resolve(); expect(h.persist.mock.calls[1]).toEqual(["b", 61_010, 61_000]);
    await vi.advanceTimersByTimeAsync(60_000); expect(h.persist.mock.calls[2]).toEqual(["b", 61_010, 121_010]);
  });
  it("skips falsy timestamps on flush without discarding their memory presence", async () => {
    vi.setSystemTime(0); presence.touchUserPresence("zero"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist).not.toHaveBeenCalled(); expect(presence.getUserLastActiveAt("zero")).toBe(0);
  });
  it("consumes the migration attempt before absent storage or a thrown legacy read", async () => {
    h.available = false; expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0, skipped: true, reason: "no_db" }); h.available = true; expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0, skipped: true }); expect(h.read).not.toHaveBeenCalled();
    vi.resetModules(); presence = await import("./user_presence.js"); const reason = Error("read"); h.read.mockImplementation(() => { throw reason; }); await expect(presence.migrateLegacySessionsJsonToRds()).rejects.toBe(reason); expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0, skipped: true });
  });
  it("prevents a concurrent migration attempt while the first write is pending", async () => {
    let release; h.read.mockReturnValue({ one: { userId: "owner", lastActiveAt: 7 } }); h.persist.mockReturnValueOnce(new Promise(resolve => { release = resolve; })); const first = presence.migrateLegacySessionsJsonToRds(); expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0, skipped: true }); release(true); expect(await first).toEqual({ migrated: 1 }); expect(h.read).toHaveBeenCalledExactlyOnceWith("sessions", {});
  });
  it("retains nullish timestamp fallback, ignores zero/NaN and allows negative/Infinity persistence", async () => {
    h.read.mockReturnValue({ zero: { userId: "zero", lastActiveAt: 0, createdAt: 10 }, missing: { userId: "Missing", createdAt: "7" }, fallback: { userId: " Fallback ", lastActiveAt: null, createdAt: 8 }, bad: { userId: "bad", lastActiveAt: "bad", createdAt: 10 }, negative: { userId: "negative", lastActiveAt: -1 }, infinite: { userId: "infinite", lastActiveAt: "Infinity" } });
    expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 4 }); expect(h.persist.mock.calls).toEqual([["missing", 7, 1000, { onlyIfNewer: true }], ["fallback", 8, 1000, { onlyIfNewer: true }], ["negative", -1, 1000, { onlyIfNewer: true }], ["infinite", Infinity, 1000, { onlyIfNewer: true }]]); expect(presence.getUserLastActiveAt("negative")).toBe(0); expect(presence.getUserLastActiveAt("infinite")).toBe(Infinity);
  });
  it("counts changed rows while preserving maximum memory timestamps and isolating failed rows", async () => {
    presence.touchUserPresence("owner"); h.read.mockReturnValue([{ userId: "OWNER", lastActiveAt: 2000 }, { userId: "owner", lastActiveAt: 3000 }, { userId: "broken", lastActiveAt: 4000 }, { userId: "owner", lastActiveAt: 1500 }]); h.persist.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockRejectedValueOnce(Error("row")).mockResolvedValueOnce(false);
    expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 1 }); expect(presence.getUserLastActiveAt("owner")).toBe(3000); expect(presence.getUserLastActiveAt("broken")).toBe(0); expect(console.log).toHaveBeenCalledWith("[presence] legacy sessions.json → RDS: 1 条"); expect(vi.getTimerCount()).toBe(1);
  });
  it("does not schedule persistence for import-only memory updates or log zero changes", async () => {
    h.read.mockReturnValue({ one: { userId: "owner", lastActiveAt: 7 } }); h.persist.mockResolvedValue(false); expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0 }); expect(presence.getUserLastActiveAt("owner")).toBe(7); expect(vi.getTimerCount()).toBe(0); expect(console.log).not.toHaveBeenCalled();
  });
  it("keeps migration timestamp conversion outside the per-row catch and retains attempted state", async () => {
    h.read.mockReturnValue({ bad: { userId: "owner", lastActiveAt: Symbol("time") }, later: { userId: "later", lastActiveAt: 7 } }); await expect(presence.migrateLegacySessionsJsonToRds()).rejects.toBeInstanceOf(TypeError); expect(h.persist).not.toHaveBeenCalled(); expect(await presence.migrateLegacySessionsJsonToRds()).toEqual({ migrated: 0, skipped: true });
  });
  it("preserves state mutation when timer scheduling throws and retains coercion exceptions", async () => {
    const reason = Error("timer"); const timeout = vi.spyOn(globalThis, "setTimeout").mockImplementationOnce(() => { throw reason; }); expect(() => presence.touchUserPresence("owner")).toThrow(reason); expect(presence.getUserLastActiveAt("owner")).toBe(1000); timeout.mockRestore();
    presence.touchUserPresence("other"); await vi.advanceTimersByTimeAsync(60_000); expect(h.persist.mock.calls.map(args => args[0])).toEqual(["owner", "other"]);
    expect(() => presence.getUserLastActiveAt({ toString() { throw reason; } })).toThrow(reason);
  });
});
