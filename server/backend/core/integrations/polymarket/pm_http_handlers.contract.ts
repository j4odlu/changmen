import {handlePmHttpRequest,handlePmGetBook} from './pm_http_handlers.ts';
import type {PmHttpHandlerResult} from './pm_http_handlers.ts';
const http: Promise<PmHttpHandlerResult> = handlePmHttpRequest({url:'https://clob.polymarket.com/time'},'user');
const book: Promise<PmHttpHandlerResult> = handlePmGetBook({tokenId:0});
declare const result: PmHttpHandlerResult;
if(result.ok){const raw: unknown = result.info;void raw;}else{const msg: string=result.msg;void msg;}
// @ts-expect-error Handlers remain asynchronous.
const immediate: PmHttpHandlerResult = handlePmGetBook({});
// @ts-expect-error Body fields require the existing request object shape.
handlePmHttpRequest(null,'user');
// @ts-expect-error Upstream payload is not newly validated as an object.
const assumed: Record<string, unknown> = result.ok ? result.info : {};
void [http,book,immediate,assumed];
