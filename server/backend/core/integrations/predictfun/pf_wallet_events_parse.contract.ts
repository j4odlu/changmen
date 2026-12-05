import type * as entry from './pf_wallet_events_parse.js';
import * as native from './pf_wallet_event_projection.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const fee: entry.PfWalletFee | null = native.parsePredictWalletFee(raw);
const amount: number | undefined = native.pfFeeAmountWeiToUsdt(raw,raw);
const hint: entry.PfWalletSettlementHint | null = native.parsePredictWalletEvent(raw);
const stub: entry.PfWalletOfficialStub | null = native.officialStubFromWalletHint({orderHash:raw,settlement:raw,executedSizeWei:raw,executedValueWei:raw});
if(stub?.status==='FILLED'){const optionalHuman: string | undefined = stub.amount;const rawShares: unknown = stub.amountFilled;void [optionalHuman,rawShares];}
const official={status:'FILLED' as const,order:{hash:'hash'}};
const attached=native.attachWalletFeeToOfficial(official,{feeAmountWei:raw,feeType:raw,executedValueWei:raw});
const retainedHash: string = attached.order.hash;
// @ts-expect-error Fees are integer strings after parsing.
const numeric: number = fee!.amountWei;
// @ts-expect-error Parser can reject a frame.
const certain: entry.PfWalletSettlementHint = native.parsePredictWalletEvent(raw);
// @ts-expect-error User-facing settlement states do not include closing.
const invalidState: entry.PfWalletSettlement = 'closing';
// @ts-expect-error Cancelled stubs have no human amount field.
if(stub?.status==='CANCELLED') stub.amount;
// @ts-expect-error Parsing is synchronous.
const asynchronous: Promise<entry.PfWalletSettlementHint | null> = native.parsePredictWalletEvent(raw);
void [boundary,reverse,fee,amount,hint,stub,attached,retainedHash,numeric,certain,invalidState,asynchronous];
