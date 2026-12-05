import type * as entry from './pf_house_approvals.js';
import * as native from './pf_house_approval_state.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const builder: entry.PfHouseApprovalBuilder = {setApprovals:async()=>({success:raw,cause:raw})};
const skipped: boolean = native.isPfHouseApprovalsSkipped();
const reset: void = native._resetHouseApprovalsStateForTests();
const result: Promise<boolean> = native.ensureHouseApprovals(builder);
const dynamic: Promise<boolean> = native.ensureHouseApprovals(raw);
// @ts-expect-error Approval preparation is asynchronous.
const immediate: boolean = native.ensureHouseApprovals(builder);
// @ts-expect-error Skip configuration is checked synchronously.
const asynchronous: Promise<boolean> = native.isPfHouseApprovalsSkipped();
// @ts-expect-error Builders expose a callable approval operation.
const invalid: entry.PfHouseApprovalBuilder = {setApprovals:true};
void [boundary,reverse,builder,skipped,reset,result,dynamic,immediate,asynchronous,invalid];
