import {settleResolvedPfOrdersForPlayer} from './pf_market_order_settlement.ts';
import type {PfSettlementStats} from './pf_exec_settle.js';
const pending: Promise<PfSettlementStats> = settleResolvedPfOrdersForPlayer(7, 'owner');
declare const stats: Awaited<typeof pending>;
const settled: number = stats.settled;
const wins: number = stats.wins;
const losses: number = stats.losses;
const delta: number = stats.balanceDelta;
// @ts-expect-error Market settlement remains asynchronous.
const immediate: PfSettlementStats = settleResolvedPfOrdersForPlayer();
// @ts-expect-error Counts stay numeric; no new string result is declared.
const textual: string = stats.settled;
void [pending, settled, wins, losses, delta, immediate, textual];
