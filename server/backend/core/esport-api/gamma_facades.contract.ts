import type * as footballEntry from "./football_gamma_fetch.js";
import type * as mlbEntry from "./mlb_gamma_fetch.js";
import type * as nbaEntry from "./nba_gamma_fetch.js";
import type * as tennisEntry from "./tennis_gamma_fetch.js";
import type { SportGammaOptions, SportGammaRuntime } from "./sport_gamma_fetch.js";
import * as football from "./football_gamma_service.ts";
import * as mlb from "./baseball_gamma_service.ts";
import * as nba from "./basketball_gamma_service.ts";
import * as tennis from "./tennis_gamma_service.ts";
const fb: typeof footballEntry = football, fbReverse: typeof football = fb;
const mb: typeof mlbEntry = mlb, mbReverse: typeof mlb = mb;
const nb: typeof nbaEntry = nba, nbReverse: typeof nba = nb;
const tn: typeof tennisEntry = tennis, tnReverse: typeof tennis = tn;
const options: SportGammaOptions = football.FOOTBALL_OPTS;
const runtime: SportGammaRuntime = { forceRefresh: "false", marker: {} };
const pending: Promise<unknown[]> = football.fetchFootballAsClientMatchDtos(runtime);
const rows: unknown[] = football.readPmFootballCollectorSnapshot();
const pendingMlb: Promise<unknown[]> = mlb.fetchMlbAsClientMatchDtos();
const pendingNba: Promise<unknown[]> = nba.fetchNbaAsClientMatchDtos();
const pendingTennis: Promise<unknown[]> = tennis.fetchTennisAsClientMatchDtos();
football.FOOTBALL_OPTS.liveBudgetMs = 1;
// @ts-expect-error Raw snapshot rows require narrowing.
const title: string = rows[0].Title;
// @ts-expect-error Football's existing direct runtime access does not accept null.
football.fetchFootballAsClientMatchDtos(null);
// @ts-expect-error This entry does not forward caller runtime options.
mlb.fetchMlbAsClientMatchDtos({ forceRefresh: true });
// @ts-expect-error Numeric configuration remains numeric.
football.FOOTBALL_OPTS.liveBudgetMs = "1";
void [fbReverse, mbReverse, nbReverse, tnReverse, options, pending, pendingMlb, pendingNba, pendingTennis, title];
