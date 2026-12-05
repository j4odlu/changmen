import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkLoginRateLimit, recordLoginFailure, recordLoginSuccess, resetLoginRateLimitForTests } from "./login_rate_limit.ts";
import { login } from "./login_service.js";

const WINDOW = 15 * 60 * 1000;
beforeEach(() => resetLoginRateLimitForTests());
afterEach(() => { resetLoginRateLimitForTests(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("login rate limit behavior", () => {
  it("limits at the eighth failure, keeps checks read-only for counts and rounds retry seconds up", () => {
    for (let i = 0; i < 7; i++) recordLoginFailure("alice", "one", 1_000);
    for (let i = 0; i < 3; i++) expect(checkLoginRateLimit("alice", "one", 1_001)).toEqual({ limited: false, retryAfterSec: 0 });
    expect(recordLoginFailure("alice", "one", 1_000)).toBeUndefined();
    expect(checkLoginRateLimit("alice", "one", 1_001)).toEqual({ limited: true, retryAfterSec: 900 });
    expect(checkLoginRateLimit("alice", "one", 2_001)).toEqual({ limited: true, retryAfterSec: 899 });
    expect(checkLoginRateLimit("alice", "one", 1_000 + WINDOW - 1)).toEqual({ limited: true, retryAfterSec: 1 });
  });

  it("aggregates thirty failures per IP and success clears only the account/IP bucket", () => {
    for (let i = 0; i < 30; i++) recordLoginFailure(`member-${i}`, "shared", 1_000);
    expect(checkLoginRateLimit("new-member", "shared", 1_001)).toEqual({ limited: true, retryAfterSec: 900 });
    expect(checkLoginRateLimit("new-member", "other", 1_001)).toEqual({ limited: false, retryAfterSec: 0 });
    expect(recordLoginSuccess("member-0", "shared")).toBeUndefined();
    expect(checkLoginRateLimit("member-0", "shared", 1_001)).toEqual({ limited: true, retryAfterSec: 900 });
  });

  it("starts a fixed window on the first check even before the first failure", () => {
    expect(checkLoginRateLimit("alice", "one", 1_000).limited).toBe(false);
    for (let i = 0; i < 8; i++) recordLoginFailure("alice", "one", 10_000);
    expect(checkLoginRateLimit("alice", "one", 10_000)).toEqual({ limited: true, retryAfterSec: 891 });
    expect(checkLoginRateLimit("alice", "one", 1_000 + WINDOW)).toEqual({ limited: false, retryAfterSec: 0 });
  });

  it("resets exactly at expiry and preserves backward-clock retry behavior", () => {
    for (let i = 0; i < 8; i++) recordLoginFailure("alice", "one", 1_000);
    expect(checkLoginRateLimit("alice", "one", -1)).toEqual({ limited: true, retryAfterSec: 902 });
    expect(checkLoginRateLimit("alice", "one", 1_000 + WINDOW - 1).limited).toBe(true);
    expect(checkLoginRateLimit("alice", "one", 1_000 + WINDOW)).toEqual({ limited: false, retryAfterSec: 0 });
    recordLoginFailure("alice", "one", 1_000 + WINDOW);
    expect(checkLoginRateLimit("alice", "one", 1_000 + WINDOW + 1).limited).toBe(false);
  });

  it("preserves String normalization, falsy aliases and account/IP isolation", () => {
    for (let i = 0; i < 8; i++) recordLoginFailure({ toString: () => " ALICE " }, " IP ", 1_000);
    expect(checkLoginRateLimit("alice", "ip", 1_001).limited).toBe(true);
    expect(checkLoginRateLimit("alice", "other-ip", 1_001).limited).toBe(false);
    expect(checkLoginRateLimit("bob", "ip", 1_001).limited).toBe(false);
    for (let i = 0; i < 8; i++) recordLoginFailure(0, false, 1_000);
    expect(checkLoginRateLimit(undefined, null, 1_001).limited).toBe(true);
    recordLoginSuccess(" ALICE ", " IP ");
    expect(checkLoginRateLimit("alice", "ip", 1_001).limited).toBe(false);
  });

  it("uses Date.now only for omitted timestamps", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    for (let i = 0; i < 8; i++) recordLoginFailure("alice", "one");
    expect(checkLoginRateLimit("alice", "one")).toEqual({ limited: true, retryAfterSec: 900 });
    expect(now).toHaveBeenCalledTimes(9);
    expect(checkLoginRateLimit("alice", "one", 1_001).limited).toBe(true);
    expect(now).toHaveBeenCalledTimes(9);
    now.mockReturnValue(1_000 + WINDOW);
    expect(checkLoginRateLimit("alice", "one").limited).toBe(false);
  });

  it("preserves coercion order, thrown reasons and a partially recorded failure", () => {
    const trace = [], reason = new Error("second IP coercion"), user = { toString() { trace.push("user"); return "alice"; } };
    let reads = 0;
    const ip = { toString() { trace.push("ip"); if (++reads === 2) throw reason; return "one"; } };
    expect(() => recordLoginFailure(user, ip, 1_000)).toThrow(reason);
    expect(trace).toEqual(["user", "ip", "ip"]);
    for (let i = 0; i < 6; i++) recordLoginFailure("alice", "one", 1_000);
    expect(checkLoginRateLimit("alice", "one", 1_001).limited).toBe(false);
    recordLoginFailure("alice", "one", 1_000);
    expect(checkLoginRateLimit("alice", "one", 1_001).limited).toBe(true);
  });

  it("retains periodic cleanup at the 256th bucket operation", () => {
    for (let i = 0; i < 8; i++) recordLoginFailure("old", "old-ip", 0);
    for (let i = 0; i < 120; i++) recordLoginFailure(`new-${i}`, "new-ip", WINDOW);
    expect(checkLoginRateLimit("old", "old-ip", 0)).toEqual({ limited: false, retryAfterSec: 0 });
  });

  it("evicts oldest buckets at the existing capacity without clearing recent limits", () => {
    for (let i = 0; i < 8; i++) recordLoginFailure("old", "old-ip", 0);
    for (let i = 0; i < 5_050; i++) recordLoginFailure(`user-${i}`, `ip-${i}`, 0);
    for (let i = 0; i < 8; i++) recordLoginFailure("recent", "recent-ip", 0);
    expect(checkLoginRateLimit("old", "old-ip", 1)).toEqual({ limited: false, retryAfterSec: 0 });
    expect(checkLoginRateLimit("recent", "recent-ip", 1)).toEqual({ limited: true, retryAfterSec: 900 });
  });

  it("resets all shared counts and lets the same account/IP start fresh", () => {
    for (let i = 0; i < 30; i++) recordLoginFailure("alice", "one", 1_000);
    expect(checkLoginRateLimit("alice", "one", 1_001).limited).toBe(true);
    expect(resetLoginRateLimitForTests()).toBeUndefined();
    expect(checkLoginRateLimit("alice", "one", 1_001)).toEqual({ limited: false, retryAfterSec: 0 });
  });

  it("shares real limiter state with the login use case and blocks before password verification", async () => {
    vi.stubEnv("AUTH_MODE", "dual"); vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", "0");
    const db = { isAuthConfigured: () => true, authSignIn: vi.fn(async () => ({ error: "password" })), recordAuthAudit: vi.fn() };
    for (let i = 0; i < 8; i++) expect((await login({ userName: "Alice", password: "synthetic" }, { db }, "same-ip")).code).toBe("INVALID_CREDENTIALS");
    expect(checkLoginRateLimit("alice", "same-ip").limited).toBe(true);
    expect((await login({ userName: "Alice", password: "synthetic" }, { db }, "same-ip")).code).toBe("RATE_LIMITED");
    expect(db.authSignIn).toHaveBeenCalledTimes(8);
    expect(db.recordAuthAudit).toHaveBeenCalledWith(expect.objectContaining({ reasonCode: "RATE_LIMITED", result: "DENIED" }));
    expect((await login({ userName: "Alice", password: "synthetic" }, { db }, "other-ip")).code).toBe("INVALID_CREDENTIALS");
    expect(db.authSignIn).toHaveBeenCalledTimes(9);
  });
});
