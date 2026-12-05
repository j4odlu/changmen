import {handlePmPrepareSubmit,handlePmSubmitOrder} from './pm_order_submission.ts';
import type {PmOrderSubmissionResult} from './pm_order_submission.ts';
const prepared: Promise<PmOrderSubmissionResult> = handlePmPrepareSubmit({playerId:47},'user');
const sent: Promise<PmOrderSubmissionResult> = handlePmSubmitOrder({playerId:47,order:{orderType:'FOK'},clientL2Timestamp:1700000000},'user');
declare const result: PmOrderSubmissionResult;
if(result.ok){const raw: unknown=result.info.pmTiming;void raw;}else{const message: string=result.msg;void message;}
// @ts-expect-error Submission remains asynchronous.
const immediate: PmOrderSubmissionResult = handlePmSubmitOrder({});
// @ts-expect-error Request body is still required.
handlePmPrepareSubmit(null,'user');
// @ts-expect-error Response fields retain raw upstream values.
const assumedId: string = result.ok ? result.info.orderID : '';
void [prepared,sent,immediate,assumedId];
