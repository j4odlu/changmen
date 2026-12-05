/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool, RdsQueryPort } from "./storage_query_port.d.ts";
import type { ClientCertificateContext } from "./client_certificate_persistence.ts";
import type { SessionQueryPool } from "./session_connection_retry.ts";
export interface SessionContext extends ClientCertificateContext { clientIp?: unknown; userAgent?: unknown }
interface OpaqueToken { id: string; secret: string; token: string }
interface SessionRow extends Record<string, unknown> {
 id?: unknown; user_id?: unknown; jwt_session_id?: unknown; sid?: unknown; secret_hash?: unknown; cert_cn?: unknown;
 revoked_at?: unknown; revoke_reason?: string | null; idle_expires_at?: unknown; absolute_expires_at?: unknown; last_seen_at?: unknown;
 cert_fingerprint?: string | null; family_id?: unknown; session_id?: unknown; expires_at?: unknown; used_at?: unknown; replaced_by_id?: unknown;
}
interface SessionQueryResult { rows: SessionRow[]; rowCount?: number | null }
interface SessionQueryPort { query(sql: string, values?: unknown[]): Promise<SessionQueryResult> }
interface SessionClient extends SessionQueryPort { release(): void }

import crypto from "node:crypto";
import { cookieOnlyAuth } from "@changmen/storage/auth_mode";
import { getPgPool } from "./rds/common.js";
import { querySessionWithReconnect } from "./rds/connection_retry.js";
import { certificateRegistryEnabled, authorizeClientCertificate } from './rds/client_certificate_store.js';

const BROWSER_SESSION_PREFIX = "bs1";
const REFRESH_TOKEN_PREFIX = "rt1";
const BROWSER_IDLE_MS = 8 * 60 * 60 * 1000;
const BROWSER_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_MS = 30 * 24 * 60 * 60 * 1000;
// [changmen 扩展] Cookie 登录仅由显式退出/撤销结束；保留 bigint 列兼容旧部署。
const PERSISTENT_EXPIRES_AT = 253402300799000;

function clean(value: unknown, maxLength: number = 512): string {
  return String(value || "").trim().slice(0, maxLength);
}

function secretHash(value: unknown): string {
  return crypto.createHash("sha256").update(String(value || ""), "utf8").digest("hex");
}

function hashMatches(actual: unknown, expected: unknown): boolean {
  const left = Buffer.from(String(actual || ""), "hex");
  const right = Buffer.from(String(expected || ""), "hex");
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

function newOpaqueToken(prefix: string): OpaqueToken {
  const id = crypto.randomUUID();
  const secret = crypto.randomBytes(32).toString("base64url");
  return { id, secret, token: `${prefix}.${id}.${secret}` };
}

function replacementOpaqueToken(previousSecret: unknown, id: string = crypto.randomUUID()): OpaqueToken {
  const pepper = String(process.env.REFRESH_TOKEN_PEPPER || process.env.JWT_SECRET || "");
  const secret = crypto
    .createHmac("sha256", pepper)
    .update(`refresh-rotation:${previousSecret}:${id}`, "utf8")
    .digest("base64url");
  return { id, secret, token: `${REFRESH_TOKEN_PREFIX}.${id}.${secret}` };
}

function parseOpaqueToken(value: unknown, prefix: string): { id: string; secret: string } | null {
  const parts = String(value || "").split(".");
  if (parts.length !== 3 || parts[0] !== prefix)
    return null;
  const id = parts[1];
  const secret = parts[2];
  if (!/^[0-9a-f-]{36}$/i.test(id) || secret.length < 32)
    return null;
  return { id, secret };
}

export function isOpaqueRefreshToken(value: unknown): boolean {
  return Boolean(parseOpaqueToken(value, REFRESH_TOKEN_PREFIX));
}

export async function createBrowserSession(userId: unknown, jwtSessionId: unknown, context: SessionContext = {}, transaction: unknown = null) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return null;
  const createdAt = Date.now();
  const opaque = newOpaqueToken(BROWSER_SESSION_PREFIX);
  let client: SessionClient | undefined;
  try {
    client = (transaction as SessionClient | null) || await pool.connect();
    if (!transaction) {
      await client.query("BEGIN");
      // 与登录共用用户行锁；禁止旧 refresh 在新登录之后撤销新 Cookie 会话。
      const { rows } = await client.query("SELECT metadata->>'active_session_id' AS sid FROM users WHERE id = $1 FOR UPDATE", [String(userId)]);
      if (String(rows[0]?.sid || "") !== String(jwtSessionId)) {
        await client.query("ROLLBACK");
        return null;
      }
    }
    await client.query(
      `UPDATE auth_sessions
       SET revoked_at = $2, revoke_reason = 'NEW_LOGIN'
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [String(userId), createdAt],
    );
    await client.query(
      `INSERT INTO auth_sessions
       (id, user_id, jwt_session_id, secret_hash, cert_cn, client_ip, user_agent, created_at,
        last_seen_at, idle_expires_at, absolute_expires_at${certificateRegistryEnabled() ? ', cert_fingerprint' : ''})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10${certificateRegistryEnabled() ? ', $11' : ''})`,
      [
        opaque.id,
        String(userId),
        String(jwtSessionId),
        secretHash(opaque.secret),
        clean(context.certCn, 160),
        clean(context.clientIp, 128),
        clean(context.userAgent, 512),
        createdAt,
        cookieOnlyAuth() ? PERSISTENT_EXPIRES_AT : createdAt + BROWSER_IDLE_MS,
        cookieOnlyAuth() ? PERSISTENT_EXPIRES_AT : createdAt + BROWSER_ABSOLUTE_MS,
        ...(certificateRegistryEnabled() ? [context.certFingerprint || null] : []),
      ],
    );
    if (!transaction)
      await client.query("COMMIT");
    return { token: opaque.token, absoluteExpiresAt: cookieOnlyAuth() ? PERSISTENT_EXPIRES_AT : createdAt + BROWSER_ABSOLUTE_MS };
  }
  catch (err) {
    if (transaction)
      throw err;
    try { await client?.query("ROLLBACK"); }
    catch { /* ignore */ }
    console.warn("[rds] createBrowserSession:", (err as { message?: unknown }).message);
    return null;
  }
  finally {
    if (!transaction)
      client?.release();
  }
}

export async function getBrowserSession(value: unknown, context: SessionContext = {}) {
  const parsed = parseOpaqueToken(value, BROWSER_SESSION_PREFIX);
  if (!parsed)
    return null;
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return { temporary: true };
  try {
    const now = Date.now();
    const { rows } = await querySessionWithReconnect<SessionQueryResult>(pool as SessionQueryPool<SessionQueryResult>,
      `SELECT id, user_id, jwt_session_id, secret_hash, cert_cn, idle_expires_at, absolute_expires_at,
              revoked_at, revoke_reason, last_seen_at${certificateRegistryEnabled() ? ', cert_fingerprint' : ''}
       FROM auth_sessions
       WHERE id = $1`,
      [parsed.id],
      "getBrowserSession.read",
    );
    const row = rows[0];
    if (!row || !hashMatches(row.secret_hash, secretHash(parsed.secret)))
      return null;
    if (row.revoked_at)
      return { revoked: true, userId: String(row.user_id), reasonCode: row.revoke_reason || "SESSION_REVOKED" };
    if (!cookieOnlyAuth() && Number(row.absolute_expires_at) <= now)
      return { invalid: true, userId: String(row.user_id), reasonCode: "BROWSER_ABSOLUTE_EXPIRED" };
    if (!cookieOnlyAuth() && Number(row.idle_expires_at) <= now)
      return { invalid: true, userId: String(row.user_id), reasonCode: "BROWSER_IDLE_EXPIRED" };
    const storedCertCn = clean(row.cert_cn, 160).toLowerCase();
    const requestCertCn = clean(context.certCn, 160).toLowerCase();
    if (row.cert_fingerprint && row.cert_fingerprint !== context.certFingerprint
      || await authorizeClientCertificate(context, String(row.user_id)))
      return { invalid: true, userId: String(row.user_id), reasonCode: 'CERT_MISMATCH' };
    if (storedCertCn && storedCertCn !== requestCertCn)
      return { invalid: true, userId: String(row.user_id), reasonCode: "CERT_MISMATCH" };
    const nextAbsolute = cookieOnlyAuth() ? PERSISTENT_EXPIRES_AT : Number(row.absolute_expires_at);
    const nextIdle = cookieOnlyAuth() ? PERSISTENT_EXPIRES_AT : Math.min(now + BROWSER_IDLE_MS, nextAbsolute);
    const touch = now - Number(row.last_seen_at || 0) >= 60_000 || cookieOnlyAuth() && Number(row.absolute_expires_at) !== PERSISTENT_EXPIRES_AT;
    if (touch) {
      const updated = await querySessionWithReconnect<SessionQueryResult>(pool as SessionQueryPool<SessionQueryResult>,
        `UPDATE auth_sessions SET last_seen_at = GREATEST(last_seen_at, $2),
          idle_expires_at = GREATEST(idle_expires_at, $3), absolute_expires_at = $4
          WHERE id = $1 AND revoked_at IS NULL RETURNING id`,
        [parsed.id, now, nextIdle, nextAbsolute],
        "getBrowserSession.touch",
      );
      if (updated.rowCount === 0)
        return { revoked: true, userId: String(row.user_id), reasonCode: "SESSION_REVOKED" };
    }
    return {
      id: String(row.id),
      userId: String(row.user_id),
      jwtSessionId: String(row.jwt_session_id),
      absoluteExpiresAt: nextAbsolute,
      idleExpiresAt: touch ? nextIdle : Number(row.idle_expires_at),
    };
  }
  catch (err) {
    console.warn("[rds] getBrowserSession:", (err as { message?: unknown }).message);
    return { temporary: true };
  }
}

export async function revokeBrowserSession(value: unknown, reason: unknown = "LOGOUT"): Promise<boolean> {
  const parsed = parseOpaqueToken(value, BROWSER_SESSION_PREFIX);
  const pool = (getPgPool as () => RdsPool | null)();
  if (!parsed || !pool)
    return false;
  try {
    const { rowCount } = await pool.query(
      `UPDATE auth_sessions
       SET revoked_at = COALESCE(revoked_at, $2), revoke_reason = $3
       WHERE id = $1 AND secret_hash = $4`,
      [parsed.id, Date.now(), clean(reason, 64), secretHash(parsed.secret)],
    );
    return (rowCount as number) > 0;
  }
  catch (err) {
    console.warn("[rds] revokeBrowserSession:", (err as { message?: unknown }).message);
    return false;
  }
}

async function insertRefreshToken(queryable: SessionQueryPort, userId: unknown, sessionId: unknown, context: SessionContext | null | undefined, familyId: unknown, suppliedOpaque: OpaqueToken | null = null) {
  const opaque = suppliedOpaque || newOpaqueToken(REFRESH_TOKEN_PREFIX);
  const now = Date.now();
  await queryable.query(
    `INSERT INTO auth_refresh_tokens
     (id, family_id, user_id, session_id, secret_hash, cert_cn, created_at, expires_at${certificateRegistryEnabled() ? ', cert_fingerprint' : ''})
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8${certificateRegistryEnabled() ? ', $9' : ''})`,
    [
      opaque.id,
      familyId,
      String(userId),
      String(sessionId),
      secretHash(opaque.secret),
      clean(context?.certCn, 160),
      now,
      now + REFRESH_TOKEN_MS,
      ...(certificateRegistryEnabled() ? [context?.certFingerprint || null] : []),
    ],
  );
  return { id: opaque.id, token: opaque.token, expiresAt: now + REFRESH_TOKEN_MS };
}

export async function issueOpaqueRefreshToken(userId: unknown, sessionId: unknown, context: SessionContext = {}, transaction: unknown = null) {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return null;
  try {
    return await insertRefreshToken((transaction as SessionQueryPort | null) || pool, userId, sessionId, context, crypto.randomUUID());
  }
  catch (err) {
    if (transaction)
      throw err;
    console.warn("[rds] issueOpaqueRefreshToken:", (err as { message?: unknown }).message);
    return null;
  }
}

export async function rotateOpaqueRefreshToken(value: unknown, context: SessionContext = {}) {
  const parsed = parseOpaqueToken(value, REFRESH_TOKEN_PREFIX);
  if (!parsed)
    return { invalid: true };
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return { temporary: true };
  let client: SessionClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, family_id, user_id, session_id, secret_hash, cert_cn,
              expires_at, used_at, revoked_at, replaced_by_id${certificateRegistryEnabled() ? ', cert_fingerprint' : ''}
       FROM auth_refresh_tokens WHERE id = $1 FOR UPDATE`,
      [parsed.id],
    );
    const row = rows[0];
    if (!row || !hashMatches(row.secret_hash, secretHash(parsed.secret)) || Number(row.expires_at) <= Date.now()) {
      await client.query("ROLLBACK");
      return { invalid: true };
    }
    const storedCertCn = clean(row.cert_cn, 160).toLowerCase();
    const requestCertCn = clean(context.certCn, 160).toLowerCase();
    if (storedCertCn && storedCertCn !== requestCertCn
      || row.cert_fingerprint && row.cert_fingerprint !== context.certFingerprint
      || await authorizeClientCertificate(context, String(row.user_id))) {
      await client.query(
        `UPDATE auth_refresh_tokens SET revoked_at = $2, revoke_reason = 'CERT_MISMATCH'
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [row.family_id, Date.now()],
      );
      await client.query("COMMIT");
      return { revoked: true };
    }
    if (row.revoked_at) {
      await client.query(
        `UPDATE auth_refresh_tokens SET revoked_at = COALESCE(revoked_at, $2), revoke_reason = 'TOKEN_REPLAY'
         WHERE family_id = $1`,
        [row.family_id, Date.now()],
      );
      await client.query("COMMIT");
      return { replayed: true, revoked: true };
    }
    if (row.used_at) {
      const replacementId = String(row.replaced_by_id || "");
      const replacement = replacementId
        ? replacementOpaqueToken(parsed.secret, replacementId)
        : null;
      const replacementResult = replacement
        ? await client.query(
            `SELECT secret_hash, expires_at, used_at, revoked_at
             FROM auth_refresh_tokens WHERE id = $1`,
            [replacementId],
          )
        : { rows: [] };
      const replacementRow = replacementResult.rows[0];
      // 首次轮换的响应可能丢失：只要替换令牌还没被使用，就幂等返回同一个令牌。
      // 一旦令牌链继续向前，旧令牌再次出现即视为真实重放并撤销整族。
      if (
        replacement
        && replacementRow
        && hashMatches(replacementRow.secret_hash, secretHash(replacement.secret))
        && !replacementRow.used_at
        && !replacementRow.revoked_at
        && Number(replacementRow.expires_at) > Date.now()
      ) {
        await client.query("COMMIT");
        return {
          userId: String(row.user_id),
          sessionId: String(row.session_id),
          refreshToken: replacement.token,
          retried: true,
        };
      }
      await client.query(
        `UPDATE auth_refresh_tokens SET revoked_at = COALESCE(revoked_at, $2), revoke_reason = 'TOKEN_REPLAY'
         WHERE family_id = $1`,
        [row.family_id, Date.now()],
      );
      await client.query("COMMIT");
      return { replayed: true, revoked: true };
    }
    const replacementOpaque = replacementOpaqueToken(parsed.secret);
    const replacement = await insertRefreshToken(
      client,
      row.user_id,
      row.session_id,
      context,
      row.family_id,
      replacementOpaque,
    );
    await client.query(
      `UPDATE auth_refresh_tokens SET used_at = $2, replaced_by_id = $3 WHERE id = $1`,
      [row.id, Date.now(), replacement.id],
    );
    await client.query("COMMIT");
    return {
      userId: String(row.user_id),
      sessionId: String(row.session_id),
      refreshToken: replacement.token,
    };
  }
  catch (err) {
    try { await client?.query("ROLLBACK"); }
    catch { /* ignore */ }
    console.warn("[rds] rotateOpaqueRefreshToken:", (err as { message?: unknown }).message);
    return { temporary: true };
  }
  finally {
    client?.release();
  }
}
