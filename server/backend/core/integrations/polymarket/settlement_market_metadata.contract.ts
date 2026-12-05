import { unwrapGammaMarkets, rememberSettlementMarket, storeGammaMarkets, lookupGammaMarket, mapDbStatus, clobMarketToGammaShape, orderLabelsFromMarket } from "./settlement_market_metadata.ts";
import type { SettlementMarketMetadata } from "./settlement_market_metadata.ts";

const market = { version: "v1", conditionId: "condition", clobTokenIds: '["101","102"]', extra: 47 };
const map = new Map<string, typeof market>();
rememberSettlementMarket(map, market);
rememberSettlementMarket(map, null);
storeGammaMarkets(map, new Set([market]));
const matched: typeof market | undefined = lookupGammaMarket(map, { market: "condition", asset_id: 47 });
const nullable: typeof market | null | undefined = lookupGammaMarket(new Map<string, typeof market | null>([["condition", null]]), { market: "condition" });
const merged: typeof market | null = clobMarketToGammaShape(null, market, "condition");
const unwrapped: SettlementMarketMetadata[] = unwrapGammaMarkets({ data: [market, null] });
const status: "Win" | "Lose" | "Return" | "None" = mapDbStatus(" win ");
const game: "" = orderLabelsFromMarket({ question: 47 }).game;
// @ts-expect-error missing map entry remains possible
const required: typeof market = lookupGammaMarket(map, {});
// @ts-expect-error rejected CLOB shape can remain null
const requiredMerge: typeof market = clobMarketToGammaShape(null, market);
// @ts-expect-error metadata lookup remains synchronous
const pending: Promise<SettlementMarketMetadata[]> = unwrapGammaMarkets([]);
// @ts-expect-error database status is the original finite union
const openStatus: "Open" = mapDbStatus("open");
void [matched, nullable, merged, unwrapped, status, game, required, requiredMerge, pending, openStatus];
