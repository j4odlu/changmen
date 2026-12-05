import {handlePmGetTrades,handlePmGetOrder,handlePmGetOpenOrders} from './pm_read_handlers.ts';
import type {PmReadHandlerResult} from './pm_read_handlers.ts';
const trades: Promise<PmReadHandlerResult> = handlePmGetTrades({playerId:47,after:1},'user');
const order: Promise<PmReadHandlerResult> = handlePmGetOrder({playerId:47,orderId:'id'},'user');
const open: Promise<PmReadHandlerResult> = handlePmGetOpenOrders({playerId:47,assetId:0},'user');
declare const result: PmReadHandlerResult;
if(result.ok){const raw: unknown=result.info;void raw;}else{const status: number | undefined=result.upstreamStatus;void status;}
// @ts-expect-error Private reads remain asynchronous.
const immediate: PmReadHandlerResult = handlePmGetTrades({});
// @ts-expect-error Request body object remains required.
handlePmGetOrder(null,'user');
// @ts-expect-error Upstream JSON is not newly validated at this boundary.
const assumed: unknown[] = result.ok ? result.info : [];
void [trades,order,open,immediate,assumed];
