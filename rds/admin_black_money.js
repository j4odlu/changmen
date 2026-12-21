import { getPgPool } from "./rds/common.js";
/** 只读 Lose 记录，保留已注销账号的历史；不读取账号凭证。 */
export async function fetchAdminBlackMoney(query) {
  const pool = getPgPool();
  if (!pool)
    throw new Error("数据库不可用，请稍后重试");
  const params = [];
  const conditions = ["m.type = 'Lose'"];
  function add(sql, value) {
    params.push(value);
    conditions.push(sql.replace("?", `$${params.length}`));
  }
  if (query.userIds !== undefined)
    add("m.user_id = ANY(?::uuid[])", query.userIds);
  if (query.userId)
    add("m.user_id = ?::uuid", query.userId);
  if (query.startAt !== undefined)
    add("m.create_at >= ?", query.startAt);
  if (query.endAt !== undefined)
    add("m.create_at < ?", query.endAt);
  if (query.provider)
    add("p.provider = ?", query.provider);
  if (query.keyword)
    add("concat_ws(' ', u.user_name, p.account_data->>'venueAccountName', p.player_name, p.platform_name, m.description, m.player_id::text) ILIKE ?", `%${query.keyword.replace(/[\\%_]/g, "\\$&")}%`);
  const from = `FROM money_logs m
    LEFT JOIN profiles u ON u.id = m.user_id
    LEFT JOIN players p ON p.id = m.player_id AND p.owner_user_id = m.user_id
    WHERE ${conditions.join(" AND ")}`;
  const { rows } = await pool.query(`WITH filtered AS (
    SELECT m.id, m.user_id, COALESCE(u.user_name, '') AS user_name,
      m.player_id, COALESCE(NULLIF(BTRIM(p.account_data->>'venueAccountName'), ''), p.player_name, '') AS player_name,
      COALESCE(p.platform_name, '') AS platform_name, COALESCE(p.provider, '') AS provider,
      -- PredictFun uses the server ledger. Other accounts need a confirmed refresh.
      CASE WHEN lower(p.provider) = 'predictfun' THEN
        CASE WHEN COALESCE(p.total_balance, 0) = 0 AND p.credit > 0 THEN p.credit ELSE p.total_balance END
        WHEN jsonb_typeof(p.account_data->'balanceUpdatedAt') = 'number'
          AND (p.account_data->>'balanceUpdatedAt') ~ '^[1-9][0-9]*$'
        THEN p.total_balance END AS account_balance,
      p.account_data->'balanceUpdatedAt' AS balance_updated_at,
      COALESCE(p.account_data->>'currency', p.account_data->>'Currency') AS account_currency,
      m.money, m.currency, m.description, m.create_at, m.updated_at
    ${from}
  ), page AS (
    SELECT * FROM filtered ORDER BY create_at DESC, id DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  ), totals AS (
    SELECT currency, SUM(money) AS money, COUNT(*)::int AS count FROM filtered GROUP BY currency
  )
  SELECT (SELECT COUNT(*)::int FROM filtered) AS total,
    COALESCE((SELECT json_agg(page ORDER BY create_at DESC, id DESC) FROM page), '[]'::json) AS list,
    COALESCE((SELECT json_agg(totals ORDER BY currency) FROM totals), '[]'::json) AS totals`, [...params, query.pageSize, (query.pageIndex - 1) * query.pageSize]);
  const row = rows[0];
  return {
    list: (row?.list ?? []),
    total: Number(row?.total) || 0,
    totals: (row?.totals ?? []),
  };
}
