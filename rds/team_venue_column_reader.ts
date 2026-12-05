/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool, RdsQueryPort } from "./storage_query_port.d.ts";
export interface VenueTeamIdRow { venue_team_id?: unknown; venue_id?: unknown }

/**
 * team_venue_maps 列名兼容：031 迁移前为 venue_id，之后为 venue_team_id。
 */

import { getPgPool } from "./rds/common.js";

let venueTeamIdColumn: "venue_team_id" | "venue_id" | null = null;

export async function resolveVenueTeamIdColumn(pool: RdsQueryPort | null = (getPgPool as () => RdsPool | null)()): Promise<"venue_team_id" | "venue_id"> {
  if (venueTeamIdColumn)
    return venueTeamIdColumn;
  if (!pool)
    throw new Error("DATABASE_URL 未配置");
  const { rows } = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'team_venue_maps'
       AND column_name IN ('venue_team_id', 'venue_id')`,
  );
  const names = new Set(rows.map(r => r.column_name));
  if (names.has("venue_team_id"))
    venueTeamIdColumn = "venue_team_id";
  else if (names.has("venue_id"))
    venueTeamIdColumn = "venue_id";
  else
    throw new Error("team_venue_maps 缺少 venue_team_id / venue_id 列");
  return venueTeamIdColumn;
}

export function readVenueTeamId(row: VenueTeamIdRow | null | undefined): string {
  if (row?.venue_team_id != null && row.venue_team_id !== "")
    return String(row.venue_team_id);
  if (row?.venue_id != null && row.venue_id !== "")
    return String(row.venue_id);
  return "";
}
