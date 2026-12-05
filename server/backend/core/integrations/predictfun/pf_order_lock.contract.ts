import type * as entry from './pf_order_service.js';
import {withHouseOrderLock} from './pf_house_order_lock.ts';
const boundary: typeof entry.withHouseOrderLock = withHouseOrderLock;
const reverse: typeof withHouseOrderLock = boundary;
const plain: Promise<number> = withHouseOrderLock(()=>7);
const nested: Promise<string> = withHouseOrderLock(async()=> 'value');
const nothing: Promise<void> = withHouseOrderLock(()=>undefined);
const raw: Promise<unknown> = withHouseOrderLock(()=>undefined as unknown);
// @ts-expect-error A callback is required.
withHouseOrderLock();
// @ts-expect-error Passing a Promise instead of a callback retains an invalid request.
withHouseOrderLock(Promise.resolve(7));
// @ts-expect-error The original queue returns an asynchronous result.
const immediate: number = withHouseOrderLock(()=>7);
void [boundary, reverse, plain, nested, nothing, raw, immediate];
