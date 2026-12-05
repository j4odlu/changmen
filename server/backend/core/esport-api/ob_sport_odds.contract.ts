import type * as entry from "./sport_ob_odds.js";
import * as native from "./ob_sport_odds_projection.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const odds: number = native.hkToDecimal("-0.97");
const line: number | null = native.parseObHandicapLine("2.5/3");
const decoded: unknown = native.decodeObSportPbPayload({ data: "raw" });
const plays: object[] = native.playsFromObMatchRow({ playData: [Object.freeze({ hpid: "4" })] });
const rows: entry.ObSportPlaySelections[] = native.extractObPlaySelections(plays[0]);
const bets: entry.ObSportListBet[] = native.listBetsFromObPlayData(plays);
const side: entry.ObOutcomeSide = native.classifyObOutcome(null, "0", "2");
const spec: entry.ObMarketSpec = { marketCode: { raw: true }, period: false };
native.OB_HPID_MARKET.custom = spec;
// @ts-expect-error Decoding does not validate JSON or envelope shape.
const normalized: { matches: object[] } = decoded;
// @ts-expect-error A missing handicap remains null.
const requiredLine: number = line;
// @ts-expect-error Mutable mapping values and inherited lookups are not validated as market codes.
const code: string = bets[0].marketCode;
// @ts-expect-error Raw play rows are not normalized into an hpid DTO.
const playId: string = plays[0].hpid;
// @ts-expect-error The selection side is a finite domain.
const invalidSide: entry.ObOutcomeSide = "unknown";
void [boundary, reverse, odds, line, decoded, plays, rows, bets, side, normalized, requiredLine, code, playId, invalidSide];
