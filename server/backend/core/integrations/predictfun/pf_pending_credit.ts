interface PfCreditClaimView {ok?: unknown; skipped?: unknown; amount?: unknown; total?: unknown}
export type PfPendingCreditResult =
 | {ok: false; skipped: true}
 | {ok: false; amount: number}
 | {ok: true; skipped: true; amount: 0}
 | {ok: true; amount: number; balance: unknown};
import * as accountStore from '../../account/account_store.js';
import {roundUsdt} from './pf_ledger.js';
import {readPfLedgerState, readPfPendingCreditUsdt} from './pf_lifecycle.js';
import {rdsOrderKey} from './pf_order_row.js';
import {withHouseOrderLock} from './pf_order_service.js';
import {loadPfOrdersStrict} from './pf_player_order_reads.ts';
import {publishPfBalanceKnown} from './pf_balance_publication.ts';

export async function applyPendingPfLedgerCredit(playerId?: unknown, userId?: unknown, row?: unknown): Promise<PfPendingCreditResult> {
  if (readPfLedgerState(row) !== "pending_credit")
    return { ok: false, skipped: true };
  const key = rdsOrderKey(row);
  if (!key)
    return { ok: false, amount: 0 };
  const claimed = await accountStore.claimCreditPfPendingOrder(playerId, key, userId) as PfCreditClaimView | null | undefined;
  if (!claimed?.ok)
    return { ok: false, amount: readPfPendingCreditUsdt(row) };
  if (claimed.skipped)
    return { ok: true, skipped: true, amount: 0 };
  if (claimed.total != null)
    await publishPfBalanceKnown(playerId, userId, claimed.total);
  return { ok: true, amount: Number(claimed.amount) || 0, balance: claimed.total };
}

export async function retryPendingPfLedgerCredits(playerId?: unknown, userId?: unknown): Promise<{creditedCount: number; creditedUsdt: number}> {
  // [P0-4 D5] 严格读：失败不得当「无 pending_credit」跳过入账
  const list = await loadPfOrdersStrict(playerId, userId);
  let creditedCount = 0;
  let creditedUsdt = 0;
  for (const row of list) {
    if (readPfLedgerState(row) !== "pending_credit")
      continue;
    let result: {ok: boolean; amount?: number} = { ok: false };
    await withHouseOrderLock(async () => {
      const freshList = await loadPfOrdersStrict(playerId, userId);
      const fresh = freshList.find(r => rdsOrderKey(r) === rdsOrderKey(row));
      if (!fresh || readPfLedgerState(fresh) !== "pending_credit")
        return;
      result = await applyPendingPfLedgerCredit(playerId, userId, fresh);
    });
    if (result.ok && result.amount! > 0) {
      creditedCount += 1;
      creditedUsdt = roundUsdt(creditedUsdt + result.amount!);
    }
  }
  return { creditedCount, creditedUsdt };
}
