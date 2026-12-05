import {parsePolymarketTokenConfig, resolvePolymarketApiCreds, collectPolymarketUserAddresses, isUserMakerOrderLeg, buildPolymarketL2Headers, buildPolymarketL2HeadersFromToken} from './clob_l2_auth.ts';
import type {PmClobL2Headers} from './clob_l2_auth.ts';
const config = parsePolymarketTokenConfig('{}');
const rawAddress: unknown = resolvePolymarketApiCreds(config).address;
const addresses: Set<string> = collectPolymarketUserAddresses(config);
const owned: boolean = isUserMakerOrderLeg({}, {}, addresses);
const headers: PmClobL2Headers = buildPolymarketL2Headers('a','key','secret','pass','POST','/order','{}',1);
const signature: string = headers.POLY_SIGNATURE;
const optional: PmClobL2Headers | null = buildPolymarketL2HeadersFromToken('{}','GET','/data/trades');
// @ts-expect-error Authentication helpers remain synchronous.
const pending: Promise<PmClobL2Headers> = headers;
// @ts-expect-error Raw resolved credentials are not newly coerced to strings.
const coerced: string = rawAddress;
void [config, rawAddress, addresses, owned, headers, signature, optional, pending, coerced];
