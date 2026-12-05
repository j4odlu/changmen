import fs from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const sourceFiles = {
  env: new URL("../../lib/env.ts", import.meta.url),
  env_composer: new URL("../../lib/env_composer.ts", import.meta.url),
};

/** Executes only copied loader sources against synthetic configuration in an owned temp tree. */
export function runEnvFixtures(cases, overrides = {}) {
  const sources = Object.fromEntries(Object.entries({ ...sourceFiles, ...overrides }).map(([key, file]) => [key, {
    text: fs.readFileSync(file, "utf8"),
    extension: String(file).endsWith(".ts") ? ".ts" : ".mjs",
  }]));
  const require = createRequire(sourceFiles.env);
  const dotenvEntry = require.resolve("dotenv");
  const env = { NODE_NO_WARNINGS: "1" };
  for (const key of ["SystemRoot", "PATH", "TEMP", "TMP", "TMPDIR"]) if (process.env[key] !== undefined) env[key] = process.env[key];
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("./env_loader_child.mjs", import.meta.url))], {
    encoding: "utf8", input: JSON.stringify({ cases, sources, dotenvEntry }), env,
    timeout: 45000, windowsHide: true, maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr || "Environment fixture child failed");
  return JSON.parse(result.stdout);
}
