import type * as entry from './pf_order_service.js';
import * as native from './pf_house_order_signer.ts';
import type {PreparedHouseSigner} from './pf_house_order_signer.ts';
const boundary: Pick<typeof entry, '_resetHouseSignerCacheForTests' | 'prepareHouseSigner'> = native;
const signer: Promise<PreparedHouseSigner> = native.prepareHouseSigner();
const cleared: void = native._resetHouseSignerCacheForTests();
// @ts-expect-error Signer preparation is asynchronous.
const immediate: PreparedHouseSigner = native.prepareHouseSigner();
// @ts-expect-error Existing credential resolution does not accept private-key overrides.
native.prepareHouseSigner({privateKey: 'override'});
void [boundary, signer, cleared, immediate];
