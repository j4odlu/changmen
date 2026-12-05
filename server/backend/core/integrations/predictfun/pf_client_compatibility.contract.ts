import {handlePfCheckBet, handlePfHouseRedeemResolved, handlePfRecoverStuckOrders} from './pf_client_compatibility.ts';
import type {PfCompatibilityFailure, PfRecoveryPreviewResult} from './pf_client_compatibility.ts';
const check: Promise<PfCompatibilityFailure> = handlePfCheckBet();
const redeem: Promise<PfCompatibilityFailure> = handlePfHouseRedeemResolved({}, 'owner');
const recovery: Promise<PfRecoveryPreviewResult> = handlePfRecoverStuckOrders({dryRun: 'false'}, 'owner');
declare const result: PfRecoveryPreviewResult;
if (result.ok) {
 const readOnly: true = result.info.dryRun;
 const pending: unknown = result.info.pendingCredit[0]?.pfPendingCreditUsdt;
 void [readOnly, pending];
} else {
 const message: string = result.msg;
 void message;
}
// @ts-expect-error Compatibility handlers remain asynchronous.
const immediate: PfCompatibilityFailure = handlePfCheckBet();
// @ts-expect-error Retired entry points never return a successful response.
const enabled: Promise<{ok: true}> = handlePfHouseRedeemResolved();
void [check, redeem, recovery, immediate, enabled];
