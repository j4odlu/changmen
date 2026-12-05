export type ObOutcomeSide = "home" | "away" | "draw" | "over" | "under" | "other";
export interface ObMarketSpec { marketCode: unknown; period: unknown; }
export interface ObSportSelection { side: ObOutcomeSide; oid: string; odds: number; name: string; }
export interface ObSportPlaySelections {
  hpid: string;
  marketCode: unknown;
  period: unknown;
  name: string;
  line: number | null;
  selections: ObSportSelection[];
}
export interface ObSportListBet {
  marketCode: unknown;
  line: number | null;
  name: string;
  period: unknown;
  hpid: string;
  homeOid: string;
  awayOid: string;
  drawOid: string;
  homeOdds: number;
  awayOdds: number;
  drawOdds: number;
}
export const OB_FOOTBALL_ID_BASE: 820000000;
export const OB_FOOTBALL_LIST_HPIDS: Set<string>;
export const OB_HPID_MARKET: Record<string, ObMarketSpec>;
export function round3(n: unknown): number;
export function hkToDecimal(hk: unknown): number;
export function parseObHandicapLine(hv: unknown): number | null;
export function decodeObSportPbPayload(envelope: unknown): unknown;
export function classifyObOutcome(ol: unknown, index: unknown, total: unknown): ObOutcomeSide;
export function playsFromObMatchRow(row: unknown): object[];
export function extractObPlaySelections(play: unknown): ObSportPlaySelections[];
export function listBetsFromObPlayData(playData: unknown): ObSportListBet[];
