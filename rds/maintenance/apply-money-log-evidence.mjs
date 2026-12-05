import { readFileSync } from "node:fs";
/** Additive evidence-table maintenance. Default is read-only; --apply is explicit. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationBody } from "./rds-migrations.mjs";
import { readRdsSchema, schemaDifferences } from "./rds-schema-check.mjs";

function evidenceSchema(schema) {
  return Object.fromEntries(Object.entries(schema).map(([kind, entries]) => [kind, Object.fromEntries(Object.entries(entries).filter(([key]) => key === "money_log_evidence" || key.startsWith("money_log_evidence.")))]));
}

export async function maintainMoneyLogEvidence(client, { apply = false } = {}) {
  await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
  try {
    await client.query("SET LOCAL lock_timeout='5s'");
    if (apply)
      await client.query(migrationBody(readFileSync(new URL("../assets/maintenance/money_log_evidence.sql", import.meta.url), "utf8")));
    const expected = JSON.parse(readFileSync(new URL("../assets/money-log-evidence-schema.json", import.meta.url), "utf8"));
    const errors = schemaDifferences(evidenceSchema(await readRdsSchema(client)), expected.schema);
    if (errors.length)
      throw new Error(`截图存储结构尚未就绪：${errors.join("; ")}`);
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    return { ready: true, applied: apply };
  }
  catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

async function runConfiguredMaintenance() {
  const db = await import("../index.js");
  await db.ensurePgPoolReady();
  const pool = db.getPgPool();
  const client = await pool.connect();
  try { process.stdout.write(`${JSON.stringify(await maintainMoneyLogEvidence(client, { apply: process.argv.includes("--apply") }))}\n`); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { client.release(); await pool.end(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  runConfiguredMaintenance().catch((error) => { console.error(error.message); process.exitCode = 1; });
