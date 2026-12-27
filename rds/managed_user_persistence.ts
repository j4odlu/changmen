/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool, RdsQueryPort } from "./storage_query_port.d.ts";
interface ManagedIdentity extends Record<string, unknown> { user_name: unknown; is_admin: unknown }
interface ManagedCount extends Record<string, unknown> { n: number }

import crypto from "node:crypto";
import { getPgPool } from "./rds/common.js";
import { ensurePgPoolReady } from "./pg_pool.js";
import { insertProfile } from "./rds/profile_store.js";

function storageError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

async function requirePool(): Promise<RdsPool> {
  await ensurePgPoolReady();
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool) throw storageError("ADMIN_USER_STORAGE_UNAVAILABLE");
  return pool;
}

/** [changmen 扩展] Preserve the existing users → profiles write order and failure behavior. */
export async function createManagedUser(name: string, password: string, now: unknown): Promise<{ id: string; userName: string }> {
  const pool = await requirePool();
  const existing = await pool.query("SELECT id FROM users WHERE lower(user_name) = lower($1)", [name]);
  if (existing.rows.length) throw storageError("ADMIN_USER_NAME_EXISTS");
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO users (id, user_name, password_hash, metadata, created_at, updated_at)
     VALUES ($1, $2, crypt($3, gen_salt('bf', 12)), '{}', $4, $4)`,
    [id, name, password, now],
  );
  const ok = await insertProfile(id, {
    id, user_name: name, accounts: [], betting_config: {}, collect_config: {}, preferences: {},
    created_at: now, updated_at: now,
  });
  if (!ok) throw storageError("ADMIN_USER_PROFILE_CREATE_FAILED");
  return { id, userName: name };
}

export async function readManagedUserIdentity(id: unknown): Promise<ManagedIdentity | null> {
  const pool = await requirePool();
  const { rows } = await pool.query<ManagedIdentity>("SELECT user_name, is_admin FROM users WHERE id = $1", [id]);
  return rows[0] || null;
}

export async function hasManagedUserName(name: unknown, excludingId: unknown): Promise<boolean> {
  const pool = await requirePool();
  const { rows } = await pool.query("SELECT id FROM users WHERE lower(user_name) = lower($1) AND id <> $2", [name, excludingId]);
  return rows.length > 0;
}

export async function deleteManagedUser(id: unknown): Promise<void> {
  const pool = await requirePool();
  await pool.query("DELETE FROM users WHERE id = $1", [id]);
}

export async function resetManagedUserPassword(id: unknown, password: unknown, now: unknown): Promise<{ userName: string } | null> {
  const pool = await requirePool();
  const { rows } = await pool.query<ManagedIdentity>("SELECT user_name FROM users WHERE id = $1", [id]);
  if (!rows[0]) return null;
  await pool.query("UPDATE users SET password_hash = crypt($2, gen_salt('bf', 12)), updated_at = $3 WHERE id = $1", [id, password, now]);
  return { userName: String(rows[0].user_name) };
}

export async function countManagedAdministrators(): Promise<number> {
  const pool = await requirePool();
  const { rows } = await pool.query<ManagedCount>("SELECT COUNT(*)::int AS n FROM users WHERE is_admin = true");
  return rows[0]?.n ?? 0;
}

export async function countManagedTeamMembers(id: unknown): Promise<number | null> {
  await ensurePgPoolReady();
  const pool = (getPgPool as () => RdsPool | null)();
  // Existing deleteTeam behavior lets its existing data method report unavailable storage.
  if (!pool) return null;
  const { rows } = await pool.query<ManagedCount>("SELECT COUNT(*)::int AS n FROM users WHERE team_id = $1", [id]);
  return rows[0]?.n ?? 0;
}

export async function getTeamViewIds(userId: string): Promise<string[]> {
  const pool = await requirePool();
  const { rows } = await pool.query<{ team_id: string }>(
    "SELECT team_id FROM user_team_view_permissions WHERE user_id = $1 ORDER BY team_id", [userId],
  );
  return rows.map(row => row.team_id);
}

export async function replaceTeamViewIds(userId: string, ids: string[]): Promise<void> {
  const client = await (await requirePool()).connect();
  try {
    await client.query("BEGIN");
    const result = await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if (!result.rows.length) throw new Error("用户不存在");
    await client.query("DELETE FROM user_team_view_permissions WHERE user_id = $1", [userId]);
    await client.query(
      "INSERT INTO user_team_view_permissions(user_id, team_id) SELECT $1, unnest($2::text[])",
      [userId, [...new Set(ids)]],
    );
    await client.query("COMMIT");
  }
  catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  finally {
    client.release();
  }
}
