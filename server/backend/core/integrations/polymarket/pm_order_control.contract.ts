import {handlePmHeartbeat,handlePmCancelOrder} from './pm_order_control.ts';
import type {PmOrderControlResult} from './pm_order_control.ts';
const heartbeat: Promise<PmOrderControlResult> = handlePmHeartbeat({playerId:47,heartbeatId:0},'user');
const cancellation: Promise<PmOrderControlResult> = handlePmCancelOrder({playerId:47,orderID:'id'},'user');
declare const result: PmOrderControlResult;
if(result.ok){const raw: unknown=result.info;void raw;}else{const message: string=result.msg;void message;}
// @ts-expect-error Order controls remain asynchronous.
const immediate: PmOrderControlResult = handlePmHeartbeat({});
// @ts-expect-error Request body object remains required.
handlePmCancelOrder(null,'user');
// @ts-expect-error Upstream cancellation response is not newly validated.
const assumed: Record<string, unknown> = result.ok ? result.info : {};
void [heartbeat,cancellation,immediate,assumed];
