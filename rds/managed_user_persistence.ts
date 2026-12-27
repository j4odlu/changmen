/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool, RdsQueryPort } from "./storage_query_port.d.ts";
interface ManagedIdentity extends Record<string, unknown> { user_name: unknown; is_admin: unknown }
interface ManagedCount extends Record<string, unknown> { n: number }

import crypto from "node:crypto";
import { evictDeletedUserSessions } from "./rds/auth_store.js";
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
  const { rows } = await pool.query<ManagedIdentity>("SELECT user_name, is_admin FROM users WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL", [id]);
  return rows[0] || null;
}

export async function hasManagedUserName(name: unknown, excludingId: unknown): Promise<boolean> {
  const pool = await requirePool();
  const { rows } = await pool.query("SELECT id FROM users WHERE lower(user_name) = lower($1) AND id <> $2", [name, excludingId]);
  return rows.length > 0;
}

/** Preserve the UUID and all financial references. The archive suffix is outside the login-name alphabet. */
export async function deleteManagedUser(id: unknown, operatorId?: unknown): Promise<string> {
  const client = await (await requirePool()).connect();
  let archivedId: string;
  try {
    await client.query("BEGIN");
    // Lock administrators in a stable order so two deletes cannot remove the final admin.
    const { rows } = await client.query<{ id: string; target: boolean; is_admin: boolean; user_name: string }>(
      `SELECT id, id = $1 AS target, is_admin, user_name FROM users
       WHERE (id = $1 OR is_admin) AND metadata->>'adminDeletedAt' IS NULL
       ORDER BY id FOR UPDATE`, [id],
    );
    const user = rows.find(row => row.target);
    if (!user) throw storageError("ADMIN_USER_MISSING");
    archivedId = user.id;
    if (archivedId === String(operatorId ?? "").trim().toLowerCase())
      throw storageError("ADMIN_USER_SELF_DELETE");
    if (user.is_admin && !rows.some(row => !row.target && row.is_admin))
      throw storageError("ADMIN_USER_LAST_ADMIN");

    const now = Date.now();
    const actor = operatorId || null;
    const archivedName = `${user.user_name}#已注销#${archivedId}`;
    const marker = JSON.stringify({
      adminDeletedAt: now, adminDeletedBy: actor, archivedUserName: user.user_name,
      active_session_id: "logged_out", leaderboardExcluded: true,
    });
    await client.query(
      `UPDATE users SET user_name = $2, password_hash = crypt(gen_random_uuid()::text, gen_salt('bf')),
        metadata = COALESCE(metadata, '{}'::jsonb) || $3::jsonb, updated_at = $4,
        is_admin = false, role = 'user', team_id = NULL WHERE id = $1`,
      [archivedId, archivedName, marker, now],
    );
    await client.query("UPDATE profiles SET user_name = $2, updated_at = $3 WHERE id = $1", [archivedId, archivedName, now]);
    await client.query("DELETE FROM user_team_view_permissions WHERE user_id = $1", [archivedId]);
    for (const table of ["auth_sessions", "auth_refresh_tokens"]) {
      await client.query(
        `UPDATE ${table} SET revoked_at = $2, revoke_reason = 'USER_DELETED'
         WHERE user_id = $1 AND revoked_at IS NULL`, [archivedId, now],
      );
    }
    // The certificate registry is an optional installation. If installed, revocation and audit must both succeed.
    const registry = await client.query("SELECT to_regclass('public.client_certificates') AS certificates");
    if (registry.rows[0]?.certificates) {
      await client.query(
        `WITH revoked AS (
           UPDATE client_certificates SET revoked_at = $2, revoked_by = $3, revoke_reason = '用户已注销'
           WHERE user_id = $1 AND revoked_at IS NULL RETURNING fingerprint
         )
         INSERT INTO client_certificate_audit(actor_id,user_id,fingerprint,operation,created_at,details)
         SELECT $3,$1,fingerprint,'REVOKE',$2,'{"reason":"用户已注销"}'::jsonb FROM revoked`,
        [archivedId, now, actor],
      );
    }
    await client.query("COMMIT");
  }
  catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  finally {
    client.release();
  }
  evictDeletedUserSessions(archivedId);
  return archivedId;
}

export async function resetManagedUserPassword(id: unknown, password: unknown, now: unknown): Promise<{ userName: string } | null> {
  const pool = await requirePool();
  const { rows } = await pool.query<ManagedIdentity>(
    `UPDATE users SET password_hash = crypt($2, gen_salt('bf', 12)), updated_at = $3
     WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL RETURNING user_name`, [id, password, now],
  );
  if (!rows[0]) return null;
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
    const result = await client.query("SELECT id FROM users WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL FOR UPDATE", [userId]);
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
