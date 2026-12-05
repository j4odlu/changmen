import { fetchGammaMarketsByConditionIds, enrichMarketsFromClob } from "./settlement_market_reader.ts";
import type { SettlementMarketMetadata } from "./settlement_market_metadata.ts";

const fetched: Promise<Map<string, SettlementMarketMetadata>> = fetchGammaMarketsByConditionIds(["condition", 47, null] as const, ["101", null] as const);
const custom = { conditionId: "condition", extra: 47 };
const source = new Map<string, typeof custom>([["condition", custom]]);
const enriched: Promise<Map<string, typeof custom>> = enrichMarketsFromClob(source, ["condition"] as const, "https://synthetic.invalid");
const existing: typeof custom | undefined = source.get("condition");
// @ts-expect-error queries remain asynchronous
const immediate: Map<string, SettlementMarketMetadata> = fetchGammaMarketsByConditionIds([]);
// @ts-expect-error condition input remains an array
fetchGammaMarketsByConditionIds("condition");
// @ts-expect-error enrichment requires a mutable Map
enrichMarketsFromClob(new Map<string, typeof custom>() as ReadonlyMap<string, typeof custom>, []);
// @ts-expect-error optional lookup does not guarantee an existing market
const guaranteed: typeof custom = source.get("missing");
void [fetched, enriched, existing, immediate, guaranteed];
