import type * as removedEntry from './pf_changmen_fee_config.js';
import type * as fieldsEntry from './pf_changmen_code_fee.js';
import * as removed from './pf_removed_fee_config.ts';
import * as fields from './pf_code_fee_fields.ts';
import { resolvePfChangmenBuyFeeRateBps, resolvePfChangmenSellFeeRateBps } from './house_credentials.js';
const removedBoundary: typeof removedEntry = removed;
const removedNative: typeof removed = removedBoundary;
const fieldsBoundary: typeof fieldsEntry = fields;
const fieldsNative: typeof fields = fieldsBoundary;
const disabled: removedEntry.RemovedPfChangmenFeeConfig = removed.savePfChangmenFeeConfig(null);
const buy: 0 = resolvePfChangmenBuyFeeRateBps();
const sell: 0 = resolvePfChangmenSellFeeRateBps();
const clamped: number = removed.clampPfChangmenFeeRateBps('12.9');
const patch: fieldsEntry.PfCodeFeePatch = fields.changmenCodeFeeSavePatch({ rateBps: null, shares: '1.5', usdt: false });
const legacy: number | undefined = fields.readChangmenCodeFeeShares(patch);
const name: typeof fieldsEntry.CHANGMEN_CODE_FEE = fields.CHANGMEN_CODE_FEE;
// @ts-expect-error Fee configuration is permanently marked removed.
const active: false = disabled.removed;
// @ts-expect-error A positive historical amount is not guaranteed to exist.
const alwaysShares: number = fields.readChangmenCodeFeeShares(null);
// @ts-expect-error The save patch contains numbers, not serialized strings.
const serialized: string | undefined = patch.pfChangmenCodeFeeShares;
// @ts-expect-error The patch helper requires an object when explicitly provided.
fields.changmenCodeFeeSavePatch(null);
void [removedBoundary, removedNative, fieldsBoundary, fieldsNative, disabled, buy, sell, clamped, patch, legacy, name, active, alwaysShares, serialized];
