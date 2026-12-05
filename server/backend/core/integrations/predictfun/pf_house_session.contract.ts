import type * as entry from './pf_house_session.js';
import * as native from './pf_house_jwt_session.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const result: Promise<{jwt: string; maker: string; apiBase: string}> = native.fetchPredictFunHouseOrderJwt();
const cleared: void = native._resetHouseSessionBuilderCacheForTests();
// @ts-expect-error Official JWT acquisition is asynchronous.
const immediate: {jwt: string} = native.fetchPredictFunHouseOrderJwt();
// @ts-expect-error Credentials are resolved internally, not accepted as request overrides.
native.fetchPredictFunHouseOrderJwt({privateKey: 'override'});
void [boundary, reverse, result, cleared, immediate];
