import { beforeEach, afterEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ driver: vi.fn(), resolve: vi.fn(), Client: vi.fn(), connect: vi.fn(), query: vi.fn(), end: vi.fn(), on: vi.fn() }));
vi.mock("node:module", () => ({ createRequire: () => Object.assign(h.driver, { resolve: h.resolve }) }));
const load = () => import("./resolve_database_url.js");
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  for (const key of ["DATABASE_URL", "DATABASE_URL_INTERNAL", "DATABASE_URL_PUBLIC", "DATABASE_RDS_TARGET", "DATABASE_SSL"]) vi.stubEnv(key, "");
  h.resolve.mockReset().mockReturnValue("synthetic-pg"); h.driver.mockReset().mockReturnValue({ Client: h.Client });
  h.connect.mockReset().mockResolvedValue(undefined); h.query.mockReset().mockResolvedValue({ rows: [] }); h.end.mockReset().mockResolvedValue(undefined);
  h.Client.mockReset().mockImplementation(function () { return { connect: h.connect, query: h.query, end: h.end, on: h.on }; });
  vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it.each(["1", "true", "require", " TRUE ", "0", "false", "", "yes"])("retains SSL interpretation for %j", async flag => {
  vi.stubEnv("DATABASE_SSL", flag); const m = await load(), expected = ["1", "true", "require"].includes(flag.trim().toLowerCase());
  expect(m.wantsPgSsl()).toBe(expected);
  expect(m.buildPgClientConfig("synthetic-url")).toEqual({ connectionString: "synthetic-url", ssl: expected ? { rejectUnauthorized: false } : false, connectionTimeoutMillis: 2500 });
  expect(m.buildPgClientConfig("synthetic-url", 123).connectionTimeoutMillis).toBe(123);
});
it("keeps an unconfigured database idle", async () => {
  const m = await load(); expect(m.hasDatabaseUrlConfig()).toBe(false); expect(await m.initDatabaseUrl()).toBeNull();
  expect(m.getResolvedDatabaseUrl()).toBeNull(); expect(m.getResolvedDatabaseLabel()).toBe(""); expect(h.Client).not.toHaveBeenCalled();
});
it("retains trimmed explicit selection and cached resolution", async () => {
  vi.stubEnv("DATABASE_URL", "  explicit  "); const m = await load();
  expect(m.getDatabaseUrlCandidates()).toEqual({ explicit: "explicit", internal: "", public: "" });
  expect(await m.initDatabaseUrl()).toBe("explicit"); vi.stubEnv("DATABASE_URL", "changed");
  expect(await m.initDatabaseUrl()).toBe("explicit"); expect(m.getResolvedDatabaseLabel()).toBe("DATABASE_URL"); expect(h.Client).not.toHaveBeenCalled();
});
it.each(["internal", "public"])("retains forced %s selection without a network probe", async target => {
  vi.stubEnv("DATABASE_URL_INTERNAL", "inside"); vi.stubEnv("DATABASE_URL_PUBLIC", "outside"); vi.stubEnv("DATABASE_RDS_TARGET", ` ${target.toUpperCase()} `);
  const m = await load(); expect(await m.initDatabaseUrl()).toBe(target === "internal" ? "inside" : "outside");
  expect(m.getResolvedDatabaseLabel()).toBe(target); expect(h.Client).not.toHaveBeenCalled();
});
it("probes internal then public and cleans up failed connections", async () => {
  vi.stubEnv("DATABASE_URL_INTERNAL", "inside"); vi.stubEnv("DATABASE_URL_PUBLIC", "outside");
  h.connect.mockRejectedValueOnce(Error("inside offline")); const m = await load();
  expect(await m.initDatabaseUrl()).toBe("outside"); expect(m.getResolvedDatabaseLabel()).toBe("public (auto)");
  expect(h.Client.mock.calls.map(([c]) => c.connectionString)).toEqual(["inside", "outside"]);
  expect(h.query).toHaveBeenCalledExactlyOnceWith("SELECT 1"); expect(h.end).toHaveBeenCalledTimes(2);
  expect(process.env.DATABASE_URL).toBe("outside"); expect(h.resolve).toHaveBeenCalledWith("pg", { paths: expect.arrayContaining([expect.stringContaining("node_modules")]) });
});
it("retains query failures, cleanup retries and explicit fallback", async () => {
  vi.stubEnv("DATABASE_URL_INTERNAL", "inside"); vi.stubEnv("DATABASE_URL", "explicit");
  h.query.mockRejectedValue(Error("probe failed")); const m = await load();
  expect(await m.initDatabaseUrl()).toBe("explicit"); expect(m.getResolvedDatabaseLabel()).toBe("DATABASE_URL");
  expect(h.Client).toHaveBeenCalledTimes(2); expect(h.end).toHaveBeenCalledTimes(2);
});
it("retains failed end retry and internal fallback", async () => {
  vi.stubEnv("DATABASE_URL_INTERNAL", "inside"); h.end.mockRejectedValue(Error("end failed"));
  const m = await load(); expect(await m.initDatabaseUrl()).toBe("inside"); expect(m.getResolvedDatabaseLabel()).toBe("internal (fallback)"); expect(h.end).toHaveBeenCalledTimes(2);
});
it("returns null when the sole public candidate fails", async () => {
  vi.stubEnv("DATABASE_URL_PUBLIC", "outside"); h.connect.mockRejectedValue(Error("public offline"));
  const m = await load(); expect(await m.initDatabaseUrl()).toBeNull(); expect(m.getResolvedDatabaseLabel()).toBe("");
});
it("keeps unknown target warning and probe error callback", async () => {
  vi.stubEnv("DATABASE_RDS_TARGET", "strange"); vi.stubEnv("DATABASE_URL_INTERNAL", "inside");
  const m = await load(); expect(await m.initDatabaseUrl()).toBe("inside");
  expect(console.warn).toHaveBeenCalledWith("[db] 未知 DATABASE_RDS_TARGET=strange，按 auto 处理");
  h.on.mock.calls[0][1](Error("synthetic connection")); expect(console.warn).toHaveBeenCalledWith("[db] RDS probe client error:", "synthetic connection");
});
it("does not swallow driver-loading and constructor failures", async () => {
  vi.stubEnv("DATABASE_URL_INTERNAL", "inside"); const m = await load(), raw = Error("driver missing");
  h.driver.mockImplementationOnce(() => { throw raw; }); await expect(m.initDatabaseUrl()).rejects.toBe(raw);
  h.Client.mockImplementationOnce(function () { throw raw; }); await expect(m.initDatabaseUrl()).rejects.toBe(raw);
  expect(h.end).not.toHaveBeenCalled();
});
