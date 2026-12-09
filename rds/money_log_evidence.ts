/// <reference path="./storage_pool_port.d.ts" />
import type { MoneyLogRow } from "./money_log_persistence.ts";
import { upsertMoneyLog } from "./money_log_persistence.ts";
import { getPgPool } from "./rds/common.js";
import { isValidLossAmount } from "@changmen/shared/money_log_config";

export const MONEY_EVIDENCE_MAX_BYTES = 1024 * 1024;

/** Only raster images are accepted; evidence is never served as public executable content. */
export function parseMoneyLogEvidence(value: unknown): { mime: string; image: Buffer } | null {
  if (value == null || value === "")
    return null;
  if (typeof value !== "string" || value.length > Math.ceil(MONEY_EVIDENCE_MAX_BYTES / 3) * 4 + 64)
    throw new Error("截图不能超过1MB");
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match)
    throw new Error("请上传 PNG、JPG 或 WebP 格式的截图");
  const image = Buffer.from(match[2], "base64");
  if (!image.length || image.length > MONEY_EVIDENCE_MAX_BYTES || image.toString("base64") !== match[2])
    throw new Error("截图数据无效或超过1MB");
  const valid = match[1] === "image/png"
    ? image.length >= 45 && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && image.toString("ascii", 12, 16) === "IHDR" && image.readUInt32BE(16) > 0 && image.readUInt32BE(20) > 0
    && image.toString("ascii", image.length - 8, image.length - 4) === "IEND"
    : match[1] === "image/jpeg"
      ? image.length >= 32 && image[0] === 255 && image[1] === 216 && image[2] === 255
      && image[image.length - 2] === 255 && image[image.length - 1] === 217
      : image.length >= 30 && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP"
        && image.readUInt32LE(4) + 8 === image.length;
  if (!valid)
    throw new Error("截图文件格式与内容不符或文件不完整");
  return { mime: match[1], image };
}

/** Row, screenshot and new-loss account soft deletion commit together. */
export async function saveMoneyLogWithEvidence(row: MoneyLogRow, value: unknown, options: { deleteAccount?: boolean } = {}): Promise<MoneyLogRow> {
  const deleteAccount = options.deleteAccount === true;
  if (String(row.type) === "Lose" && !isValidLossAmount(row.money))
    throw new Error("被黑金额必须是大于 0 的有效数字");
  if (deleteAccount && (Number(row.id) || String(row.type) !== "Lose"))
    throw new Error("仅新增被黑记录可自动删除账号");
  const evidence = parseMoneyLogEvidence(value);
  const pool = getPgPool();
  if (!pool)
    throw new Error("数据库不可用，请稍后重试");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const id = Number(row.id) || 0;
    if (id) {
      const existing = (await client.query("SELECT user_id, player_id FROM money_logs WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!existing || String(existing.user_id) !== String(row.user_id) || Number(existing.player_id) !== Number(row.player_id))
        throw new Error("资金记录不存在或不属于该账号");
    }
    if (String(row.type) === "Lose" && !evidence) {
      const stored = id ? await client.query("SELECT log_id FROM money_log_evidence WHERE log_id=$1", [id]) : { rows: [] };
      if (!stored.rows.length)
        throw new Error("被黑记录必须提交账户黑钱截图");
    }
    const saved = await upsertMoneyLog(row, { client });
    if (!saved)
      throw new Error("资金记录保存失败");
    if (evidence) {
      await client.query(`INSERT INTO money_log_evidence(log_id,mime,image,created_at,updated_at)
        VALUES($1,$2,$3,$4,$4) ON CONFLICT(log_id) DO UPDATE
        SET mime=EXCLUDED.mime,image=EXCLUDED.image,updated_at=EXCLUDED.updated_at`, [saved.id, evidence.mime, evidence.image, Date.now()]);
    }
    if (deleteAccount) {
      const deleted = await client.query(`UPDATE players
        SET deleted_at=$2, updated_at=$2, delete_description=$3,
          account_data=COALESCE(account_data, '{}'::jsonb)
            || jsonb_build_object('_deletion', jsonb_build_object('kind', 'loss', 'at', $2::bigint))
        WHERE id=$1 AND owner_user_id=$4::uuid AND deleted_at IS NULL
        RETURNING id`, [Number(row.player_id), Date.now(), "账户被黑", row.user_id]);
      if (!deleted.rows.length)
        throw new Error("账号不存在、已删除或不属于当前用户，未保存被黑记录");
    }
    await client.query("COMMIT");
    return { ...saved, accountDeleted: deleteAccount };
  }
  catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if ((error as { code?: string }).code === "42P01")
      throw new Error("截图存储尚未配置，请联系管理员完成数据库升级");
    throw error;
  }
  finally { client.release(); }
}

export async function fetchMoneyLogEvidence(logId: number, scope: { userId?: string; userIds?: string[] }): Promise<string | null> {
  if (!Number.isSafeInteger(logId) || logId <= 0)
    throw new Error("记录ID无效");
  const pool = getPgPool();
  if (!pool)
    throw new Error("数据库不可用，请稍后重试");
  const params: unknown[] = [logId];
  let where = "m.id=$1";
  if (scope.userId) {
    params.push(scope.userId);
    where += " AND m.user_id=$2::uuid";
  }
  else if (scope.userIds !== undefined) {
    params.push(scope.userIds);
    where += " AND m.user_id=ANY($2::uuid[])";
  }
  const row = (await pool.query(`SELECT e.mime,e.image FROM money_logs m
    JOIN money_log_evidence e ON e.log_id=m.id WHERE ${where}`, params)).rows[0];
  return row ? `data:${String(row.mime)};base64,${Buffer.from(row.image as Uint8Array).toString("base64")}` : null;
}
