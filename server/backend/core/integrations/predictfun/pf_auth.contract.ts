import type * as entry from './pf_auth.js';
import type * as api from './pf_api.js';
import * as native from './pf_house_jwt_cache.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const request: entry.PfHouseJwtRequest = {apiBase:raw,signer:raw,signMessage:async(message:string)=>({message})};
const token: Promise<string> = native.fetchPredictFunHouseJwt(request);
const cacheOnly: Promise<string> = native.fetchPredictFunHouseJwt({apiBase:raw,signer:raw});
const cleared: void = native.clearPredictFunHouseJwtCache();
declare const get: typeof api.predictFunGet;
const unvalidated: Promise<unknown> = get(raw);
// @ts-expect-error A successful HTTP payload remains unvalidated.
const assumed: Promise<{data:{token:string}}> = get(raw);
// @ts-expect-error JWT requests require an options object when called.
native.fetchPredictFunHouseJwt(null);
// @ts-expect-error Signing callbacks accept the normalized message string.
native.fetchPredictFunHouseJwt({signMessage:(message:number)=>message});
// @ts-expect-error Official JWT acquisition is asynchronous.
const immediate: string = native.fetchPredictFunHouseJwt(request);
void [boundary,reverse,request,token,cacheOnly,cleared,unvalidated,assumed,immediate];
