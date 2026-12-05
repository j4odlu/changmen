import type * as oddsEntry from "./default_odds.js";
import type * as pmEntry from "./pm_prematch.js";
import * as odds from "./initial_odds_service.ts";
import * as pm from "./pm_prematch_projection.ts";
const oddsBoundary: typeof oddsEntry = odds;
const oddsReverse: typeof odds = oddsBoundary;
const pmBoundary: typeof pmEntry = pm;
const pmReverse: typeof pm = pmBoundary;
const store: oddsEntry.OddsStore = { "7:Home": "1.9" };
const api: oddsEntry.DefaultOddsApi = odds.createDefaultOddsApi(() => store, (_name, next) => next, { writeDebounced: null });
const matches: oddsEntry.DefaultOddsMatch[] = [{ ID: "1", Bets: [{ ID: 7, Sources: { OB: { HomeOdds: "1.9" } } }] }];
const saved: oddsEntry.OddsStore = api.recordFromMatchList(matches);
const batch: Promise<Record<string, number>> = api.getMatchDefaultOdds(Object.freeze(["1"]), () => matches, null);
const single: Promise<unknown> = api.getDefaultOddsSingle("7", "Home", async () => matches);
const projected = pm.attachPmPrematchPrices([{ marker: "kept", Bets: [{ Sources: { Polymarket: { HomeID: 7 } } }] }], async tokens => ({ [tokens[0]]: { price: ".5" } }));
const rows: Promise<{ marker: string; PmPrematch: Record<string, unknown> }[]> = projected;
const replacement = pm.attachPmPrematchPrices([{ Bets: [], PmPrematch: { obsolete: true } }], async () => ({}));
declare const replaced: Awaited<typeof replacement>[number];
// @ts-expect-error The old PmPrematch object is replaced and cannot promise its old fields.
const obsolete: boolean = replaced.PmPrematch.obsolete;
// @ts-expect-error Raw stored odds are not automatically converted on the read path.
const rawOdds: number = api.readStore()["7:Home"];
// @ts-expect-error PM match inputs must remain arrays.
pm.attachPmPrematchPrices({});
// @ts-expect-error Store reads must remain callable.
odds.createDefaultOddsApi({}, () => {});
// @ts-expect-error Batch reads remain asynchronous.
const immediate: Record<string, number> = api.getMatchDefaultOdds([1], () => matches);
void [oddsBoundary, oddsReverse, pmBoundary, pmReverse, saved, batch, single, rows, obsolete, rawOdds, immediate];
