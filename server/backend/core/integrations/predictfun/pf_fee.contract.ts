import type * as entry from './pf_fee.js';
import * as native from './pf_fee_calculations.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const official: entry.PfOfficialFee = native.extractPfFeeFromOfficial({pfWalletFee:raw,fee:raw});
const exact: bigint = native.decimalSharesToWei(raw);
const shares: number = native.weiToSharesDecimal(raw);
const holdWei: bigint | undefined = native.computePfHoldSharesWei({pfSharesWei:raw,pfShares:raw,pfFeeType:raw,pfFeeAmountWei:raw});
const hold: number | undefined = native.computePfHoldShares({pfSide:raw});
const net: number = native.netSellProceedsAfterCollateralFee(raw,{pfFeeUsdt:raw,type:raw});
const fee: number = native.computeChangmenPfFeeAmount(raw,raw);
const oldFee: number = native.computeChangmenPfFeeUsdt(raw,raw);
const buy: entry.PfBuyFeeResult = native.applyChangmenBuyFeeToHoldShares(raw,raw);
const sell: entry.PfSellFeeResult = native.netSellProceedsAfterChangmenFee(raw,raw);
const patch: entry.PfFeeSavePatch = native.resolvePfFeeSavePatch({fee:raw},{PfShares:raw,PfFeeUsdt:raw},{pfSharesWei:raw});
// @ts-expect-error Exact holdings remain bigint, not float.
const floating: number = native.decimalSharesToWei(raw);
// @ts-expect-error Invalid or exhausted holdings may be absent.
const certain: number = native.computePfHoldShares({pfShares:raw});
// @ts-expect-error Storage patch options are an object when explicitly supplied.
native.resolvePfFeeSavePatch(null,null,null);
// @ts-expect-error Generated patch fields have fixed numeric/string types.
const badPatch: entry.PfFeeSavePatch = {pfHoldSharesWei:1};
// @ts-expect-error Patch preparation is synchronous.
const asynchronous: Promise<entry.PfFeeSavePatch> = native.resolvePfFeeSavePatch();
void [boundary,reverse,official,exact,shares,holdWei,hold,net,fee,oldFee,buy,sell,patch,floating,certain,badPatch,asynchronous];
