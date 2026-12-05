import {parseBodyField,findPolymarketAccountRow,clobGateway,parseUpstreamJson,pmReadFailure,extractHeartbeatId,extractHeartbeatIdFromError} from './pm_client_helpers.ts';
import type {PmClientAccountRow,PmReadFailureResult} from './pm_client_helpers.ts';
const body: unknown = parseBodyField('{}');
const row: PmClientAccountRow | null = findPolymarketAccountRow([{accountId:1,provider:'polymarket'}],1);
const gateway: string = clobGateway(row);
const upstream: unknown = parseUpstreamJson({status:200,text:'[]'});
const failure: PmReadFailureResult = pmReadFailure({status:429});
const noSuccess: false = failure.ok;
const id: string = extractHeartbeatId({heartbeat_id:0});
const recovered: string = extractHeartbeatIdFromError(Error('heartbeat_id: test'));
// @ts-expect-error Parsed upstream JSON is not newly validated as an object.
const assumed: Record<string, unknown> = upstream;
// @ts-expect-error Account lookup requires a row sequence.
findPolymarketAccountRow(null,1);
// @ts-expect-error Helper functions remain synchronous.
const promise: Promise<string> = clobGateway(row);
void [body,row,gateway,upstream,failure,noSuccess,id,recovered,assumed,promise];
