/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool } from "./storage_query_port.d.ts";
export interface ProfileRow extends Record<string, unknown> { id: string; user_name: string; is_admin?: unknown; role?: unknown; team_id?: unknown; accounts?: unknown; betting_config?: unknown; collect_config?: unknown; preferences?: unknown; created_at?: unknown; updated_at?: unknown; leaderboard_excluded?: unknown }
export interface TeamRow extends Record<string, unknown> { id: string; name: string; created_at?: unknown; updated_at?: unknown }
export interface ProfileInsert extends Record<string, unknown> { id?: unknown; user_name?: unknown; accounts?: unknown; betting_config?: unknown; collect_config?: unknown; preferences?: unknown; created_at?: unknown; updated_at?: unknown }
export interface PresenceOptions { onlyIfNewer?: boolean }

/**
 * profiles 表读写及 users 用户名/管理员/metadata 更新。
 */

import { _jsonb, getPgPool } from "./rds/common.js";
import { ensurePgPoolReady } from "./pg_pool.js";

const PROFILE_WITH_ADMIN_FROM = `
  FROM profiles p
  JOIN users u ON u.id = p.id AND u.metadata->>'adminDeletedAt' IS NULL`;

/** 拉取所有 profiles 到内存（启动时调用） */
export async function fetchProfiles() {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return [];
  try {
    const { rows } = await pool.query<ProfileRow>(`SELECT p.*, u.is_admin, u.role, u.team_id,
      (u.metadata->'leaderboardExcluded' = 'true'::jsonb) AS leaderboard_excluded ${PROFILE_WITH_ADMIN_FROM}`);
    return rows || [];
  }
  catch (err) {
    console.error("[rds] fetchProfiles 失败:", (err as { message?: string }).message);
    return [];
  }
}

/** 按 uid 读单个 profile */
export async function fetchProfileById(uid: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return null;
  try {
    const { rows } = await pool.query<ProfileRow>(
      `SELECT p.*, u.is_admin, u.role, u.team_id ${PROFILE_WITH_ADMIN_FROM} WHERE p.id = $1`,
      [String(uid)],
    );
    return rows[0] || null;
  }
  catch (err) {
    console.warn("[rds] fetchProfileById:", (err as { message?: string }).message);
    return null;
  }
}

const PROFILE_JSONB_COLS = new Set(["accounts", "betting_config", "collect_config", "preferences"]);

/** [changmen 扩展] Presence remains best effort and must not initialize storage. */
export function hasProfileMetadataStorage() {
  return Boolean((getPgPool as () => RdsPool | null)());
}

/** [changmen 扩展] Preserve login confirmation semantics; merge only login-owned fields. */
export async function recordUserLoginMetadata(userId: unknown, clientIp: unknown) {
  const row = await fetchProfileById(userId);
  if (!row)
    return false;
  const preferences = { lastLoginIp: clientIp, lastLoginAt: Date.now() };
  const updatedAt = Date.now();
  await ensurePgPoolReady();
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  const { rowCount } = await pool.query(
    `UPDATE profiles
     SET preferences = (CASE WHEN jsonb_typeof(preferences) = 'object' THEN preferences ELSE '{}'::jsonb END) || $2::jsonb,
         updated_at = $3
     WHERE id = $1`,
    [String(userId), JSON.stringify(preferences), updatedAt],
  );
  return (rowCount as number) > 0;
}

/**
 * [changmen 扩展] Live flush retains its existing last-write behavior. Legacy import
 * alone uses onlyIfNewer. Scheduling, memory state and error policy belong to the caller.
 */
export async function persistUserPresence(userId: unknown, lastActiveAt: unknown, updatedAt: unknown, { onlyIfNewer = false }: PresenceOptions = {}) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  const values = [userId, JSON.stringify({ lastActiveAt }), updatedAt];
  if (onlyIfNewer)
    values.push(lastActiveAt);
  const { rowCount } = await pool.query(
    `UPDATE profiles
     SET preferences = COALESCE(preferences, '{}'::jsonb) || $2::jsonb,
         updated_at = $3
     WHERE id = $1${onlyIfNewer ? " AND COALESCE((preferences->>'lastActiveAt')::bigint, 0) < $4" : ""}`,
    values,
  );
  return (rowCount as number) > 0;
}

/** 由 patch 构建 `UPDATE profiles` 的 SQL + 参数；无可写列时返回 null */
function buildProfileUpdate(uid: unknown, patch: Record<string, unknown>) {
  const keys = Object.keys(patch).filter(k => k !== "updated_at");
  if (!keys.length)
    return null;
  const sets = [];
  const vals: unknown[] = [String(uid)];
  for (const k of keys) {
    vals.push(PROFILE_JSONB_COLS.has(k) ? _jsonb(patch[k], patch[k]) : patch[k]);
    sets.push(PROFILE_JSONB_COLS.has(k) ? `${k} = $${vals.length}::jsonb` : `${k} = $${vals.length}`);
  }
  vals.push(Date.now());
  sets.push(`updated_at = $${vals.length}`);
  return { sql: `UPDATE profiles SET ${sets.join(", ")} WHERE id = $1`, vals };
}

/** fire-and-forget：更新 profile 字段 */
export function writeProfile(uid: unknown, patch: Record<string, unknown>) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return;
  const q = buildProfileUpdate(uid, patch);
  if (!q)
    return;
  Promise.resolve()
    .then(() => pool.query(q.sql, q.vals))
    .catch(err => console.warn("[rds:profiles]", (err as { message?: string }).message));
}

/**
 * await 版：更新 profile 字段，失败向上抛（关键写路径用，供上层回滚内存 / 反馈失败）。
 * 无 pool 或目标 profile 未被更新时必须失败，不能向调用方确认持久化。
 */
export async function writeProfileAsync(uid: unknown, patch: Record<string, unknown>) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("数据库不可用，配置未保存");
  const q = buildProfileUpdate(uid, patch);
  if (!q)
    return;
  const { rowCount } = await pool.query(q.sql, q.vals);
  if (rowCount !== 1)
    throw new Error("配置保存未确认：用户 profile 不存在");
}

/** 在 profiles 表中创建新用户行（首次登录触发器未执行时的兜底） */
export async function insertProfile(uid: unknown, data: ProfileInsert) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  const rdsArgs = [
    String(data.id || uid),
    String(data.user_name || ""),
    JSON.stringify(data.accounts ?? []),
    JSON.stringify(data.betting_config ?? {}),
    JSON.stringify(data.collect_config ?? {}),
    JSON.stringify(data.preferences ?? {}),
    Number(data.created_at) || Date.now(),
    Number(data.updated_at) || Date.now(),
  ];
  try {
    await pool.query(
      `INSERT INTO profiles (id, user_name, accounts, betting_config, collect_config, preferences, created_at, updated_at)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      rdsArgs,
    );
    return true;
  }
  catch (err) {
    console.warn("[rds] insertProfile:", (err as { message?: string }).message);
    return false;
  }
}

/** fire-and-forget：替换用户账号列表 */
export function writeAccounts(uid: unknown, accounts: unknown) {
  writeProfile(uid, { accounts });
}

/** 管理端：全量 profiles 摘要 */
export async function fetchProfilesAdmin() {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return [];
  try {
    const { rows } = await pool.query<ProfileRow>(
      `SELECT p.id, p.user_name, p.accounts, p.betting_config, p.collect_config, p.preferences,
              p.created_at, p.updated_at, u.is_admin, u.role, u.team_id
       ${PROFILE_WITH_ADMIN_FROM}
       ORDER BY p.user_name ASC`,
    );
    return rows || [];
  }
  catch (err) {
    console.warn("[rds] fetchProfilesAdmin:", (err as { message?: string }).message);
    return [];
  }
}

/** 写入 user metadata（fire-and-forget；单 session 请用 setActiveSessionId） */
export function writeUserMetadata(userId: unknown, metadata: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return;
  Promise.resolve()
    .then(() =>
      pool.query(
        "UPDATE users SET metadata = metadata || $2::jsonb, updated_at = $3 WHERE id = $1",
        [String(userId), JSON.stringify(metadata || {}), Date.now()],
      ),
    )
    .catch(err => console.warn("[rds] writeUserMetadata:", (err as { message?: string }).message));
}

/** [changmen 扩展] 排行榜排除配置属于管理策略，不放入用户可写的 preferences。 */
export async function fetchLeaderboardUsers() {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("数据库不可用");
  const { rows } = await pool.query<ProfileRow>(`SELECT id, user_name, is_admin, role,
    (metadata->'leaderboardExcluded' = 'true'::jsonb) AS leaderboard_excluded
    FROM users WHERE metadata->>'adminDeletedAt' IS NULL ORDER BY user_name ASC`);
  return rows;
}

export async function setUserLeaderboardExcluded(userId: unknown, excluded: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("数据库不可用");
  const { rows } = await pool.query<ProfileRow>(`UPDATE users
    SET metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb, updated_at = $3
    WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL RETURNING id, user_name, is_admin, role,
    (metadata->'leaderboardExcluded' = 'true'::jsonb) AS leaderboard_excluded`,
  [String(userId), JSON.stringify({ leaderboardExcluded: excluded }), Date.now()]);
  if (!rows.length)
    throw new Error("用户不存在");
  return rows[0];
}

/** 更新登录用户名（users + profiles 同步） */
export async function updateUserName(userId: unknown, userName: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  const id = String(userId);
  const name = String(userName);
  const now = Date.now();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const u = await client.query(
      "UPDATE users SET user_name = $2, updated_at = $3 WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL",
      [id, name, now],
    );
    if (!u.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const p = await client.query(
      "UPDATE profiles SET user_name = $2, updated_at = $3 WHERE id = $1",
      [id, name, now],
    );
    if (!p.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query("COMMIT");
    return true;
  }
  catch (err) {
    await client.query("ROLLBACK");
    if ((err as { code?: unknown }).code === "23505") {
      const dup = new Error("用户名已存在") as Error & { code: string };
      dup.code = "DUPLICATE_USER_NAME";
      throw dup;
    }
    console.warn("[rds] updateUserName:", (err as { message?: string }).message);
    throw err;
  }
  finally {
    client.release();
  }
}

/** 更新用户管理员标志 */
export async function updateUserIsAdmin(userId: unknown, isAdmin: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  try {
    const { rowCount } = await pool.query(
      `UPDATE users SET is_admin = $2, updated_at = $3 WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL`,
      [String(userId), Boolean(isAdmin), Date.now()],
    );
    return (rowCount as number) > 0;
  }
  catch (err) {
    console.warn("[rds] updateUserIsAdmin:", (err as { message?: string }).message);
    return false;
  }
}

const VALID_ROLES = ["admin", "leader", "user"];

/** 更新用户角色，同步 is_admin */
export async function updateUserRole(userId: unknown, role: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  if (!VALID_ROLES.includes(role as string))
    return false;
  try {
    const { rowCount } = await pool.query(
      `UPDATE users SET role = $2, is_admin = $3, updated_at = $4 WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL`,
      [String(userId), role, role === "admin", Date.now()],
    );
    return (rowCount as number) > 0;
  }
  catch (err) {
    console.warn("[rds] updateUserRole:", (err as { message?: string }).message);
    return false;
  }
}

/** 更新用户所属团队 */
export async function updateUserTeamId(userId: unknown, teamId: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  try {
    const { rowCount } = await pool.query(
      `UPDATE users SET team_id = $2, updated_at = $3 WHERE id = $1 AND metadata->>'adminDeletedAt' IS NULL`,
      [String(userId), teamId || null, Date.now()],
    );
    return (rowCount as number) > 0;
  }
  catch (err) {
    console.warn("[rds] updateUserTeamId:", (err as { message?: string }).message);
    return false;
  }
}

// ── teams 表 CRUD ──────────────────────────────────────────────────

export async function fetchTeams() {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return [];
  try {
    const { rows } = await pool.query<TeamRow>("SELECT * FROM teams ORDER BY name ASC");
    return rows || [];
  }
  catch (err) {
    console.warn("[rds] fetchTeams:", (err as { message?: string }).message);
    return [];
  }
}

export async function upsertTeam(id: unknown, name: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  const now = Date.now();
  try {
    await pool.query(
      `INSERT INTO teams (id, name, created_at, updated_at) VALUES ($1, $2, $3, $3)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = EXCLUDED.updated_at`,
      [String(id), String(name), now],
    );
    return true;
  }
  catch (err) {
    console.warn("[rds] upsertTeam:", (err as { message?: string }).message);
    return false;
  }
}

export async function deleteTeam(id: unknown) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  try {
    const { rowCount } = await pool.query("DELETE FROM teams WHERE id = $1", [String(id)]);
    return (rowCount as number) > 0;
  }
  catch (err) {
    console.warn("[rds] deleteTeam:", (err as { message?: string }).message);
    return false;
  }
}
