import type { PredictFunBetInput, PredictFunMarketFields, PredictFunTokenLookup } from "../ops/pf_bet_source.ts";
import { attachPredictFunMarketIds, predictFunMarketIdByToken, __resetPfTokenMarketCacheForTests } from "../ops/pf_bet_source.ts";

const source = { HomeID: 7, AwayID: "a", tag: { revision: 7 as const } };
const bet: PredictFunBetInput = { MarketID: "market", SourceHomeID: 7, SourceAwayID: null };
const lookup: PredictFunTokenLookup = token => token === "7" ? "market" : "";
const projected = attachPredictFunMarketIds(source, bet, lookup);
const revision: 7 = projected.tag.revision;
const home: string | undefined = projected.HomeMarketID;
const fields: PredictFunMarketFields = projected;
const token: string = predictFunMarketIdByToken(null);
predictFunMarketIdByToken(7);
attachPredictFunMarketIds({}, null);
attachPredictFunMarketIds({}, undefined);
__resetPfTokenMarketCacheForTests();
// @ts-expect-error The source must be an object that can receive projected fields.
attachPredictFunMarketIds(null, bet);
// @ts-expect-error Custom lookups return textual market IDs.
attachPredictFunMarketIds(source, bet, () => 7);
// @ts-expect-error Projected IDs remain optional because a lookup can miss.
const required: string = projected.AwayMarketID;
// @ts-expect-error Existing market fields use textual market IDs.
attachPredictFunMarketIds({ HomeMarketID: 7 }, bet);
void [revision, home, fields, token, required];
