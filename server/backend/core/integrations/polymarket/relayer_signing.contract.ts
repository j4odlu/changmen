import type * as entry from './relayer_sign.js';
import type * as unifiedEntry from './relayer_sign_unified.js';
import * as native from './relayer_sign_dispatch.ts';
import * as unified from './relayer_sign_unified.js';
const publicBoundary: typeof entry = native;
const nativeBoundary: typeof native = publicBoundary;
const unifiedBoundary: typeof unifiedEntry = unified;
const nativeUnified: typeof unified = unifiedBoundary;
const result: Promise<entry.PolymarketRelayerSignResult> = native.signPolymarketRelayerRequest(null);
const raw: Promise<entry.PolymarketRelayerSignResult> = unified.signPolymarketRelayerRequestUnified({ method: true, body: 12 });
const defaults: Promise<entry.PolymarketRelayerSignResult> = unified.signPolymarketRelayerRequestUnified();
const creds = { key: 'synthetic-key', secret: 'synthetic-secret', passphrase: 'synthetic-passphrase' };
const headers: Promise<unifiedEntry.PolymarketBuilderHeaders> = unified.createPolymarketBuilderHeaders(creds, 'POST', '/synthetic');
const sdk: 'unified' = native.resolvePolymarketRelayerSignSdk();
const status: entry.PolymarketRelayerPublicStatus = native.getPolymarketRelayerPublicStatus();
async function narrow() {
  const signed = await result;
  if (signed.ok) { const signature: string = signed.headers.POLY_BUILDER_SIGNATURE!; void signature; }
  else { const message: string = signed.msg; void message; }
}
// @ts-expect-error Signing remains asynchronous.
const synchronous: entry.PolymarketRelayerSignResult = native.signPolymarketRelayerRequest({});
// @ts-expect-error Direct SDK headers require complete Builder credentials.
unified.createPolymarketBuilderHeaders({ key: 'synthetic' }, 'POST', '/synthetic');
// @ts-expect-error The direct helper accepts an already serialized request body.
unified.createPolymarketBuilderHeaders(creds, 'POST', '/synthetic', {});
void [publicBoundary, nativeBoundary, unifiedBoundary, nativeUnified, result, raw, defaults, headers, sdk, status, narrow, synchronous];
