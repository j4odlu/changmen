import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTemporaryPostgres } from "./temporary-postgres.mjs";

const backend = new URL("../../server/backend/", import.meta.url);
const require = createRequire(new URL("package.json", backend));
const vitest = path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs");

await withTemporaryPostgres(async () => {
  const { getPgPool } = await import("@changmen/db");
  const pool = getPgPool();
  try {
    await pool.query("CREATE DATABASE changmen_auth_test");
    const testUrl = new URL(process.env.DATABASE_URL);
    assert.equal(testUrl.hostname, "127.0.0.1");
    testUrl.pathname = "/changmen_auth_test";
    const result = spawnSync(process.execPath, [vitest, "run",
      "core/auth/auth_login_postgres.integration.test.mjs", "--maxWorkers=1"], {
      cwd: fileURLToPath(backend), env: { ...process.env, AUTH_TEST_DATABASE_URL: testUrl.href },
      stdio: "inherit", windowsHide: true, timeout: 60_000,
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  }
  finally { await pool.end(); }
});
