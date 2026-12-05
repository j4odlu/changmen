import type {PfStuckListingResult} from './pf_recover_stuck.js';
export type PfCompatibilityFailure = {ok: false; msg: string};
export type PfRecoveryPreviewResult = PfCompatibilityFailure | {ok: true; info: {dryRun: true; playerId: unknown} & PfStuckListingResult};
import {PF_MEMBERSHIP_REMOVED_MSG} from '../../account/admin_pf.js';
import {listPfStuckOrdersForPlayer} from './pf_recover_stuck.js';
import {assertPfPlayer} from './pf_client_order_helpers.ts';

export async function handlePfCheckBet(_body?: unknown, _userId?: unknown): Promise<PfCompatibilityFailure> {
  return {
    ok: false,
    msg: "PredictFun 预检已改在浏览器执行；请升级客户端后重试",
  };
}

export async function handlePfHouseRedeemResolved(_body?: unknown, _userId?: unknown): Promise<PfCompatibilityFailure> {
  return { ok: false, msg: PF_MEMBERSHIP_REMOVED_MSG };
}

export async function handlePfRecoverStuckOrders(body?: unknown, userId?: unknown): Promise<PfRecoveryPreviewResult> {
  const dryRun = Boolean((body as {dryRun?: unknown} | null | undefined)?.dryRun);
  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;
  try {
    if (dryRun) {
      const listed = await listPfStuckOrdersForPlayer(gate.playerId, userId);
      return {
        ok: true,
        info: {
          dryRun: true,
          playerId: gate.playerId,
          ...listed,
        },
      };
    }
    return { ok: false, msg: PF_MEMBERSHIP_REMOVED_MSG };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
