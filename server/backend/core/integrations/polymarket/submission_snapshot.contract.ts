import {recoverPmSubmissionFromLogs} from './submission_snapshot_recovery.ts';
import type {PmSubmission} from '@changmen/shared/pm_submission';
const snapshot: PmSubmission | null = recoverPmSubmissionFromLogs([{title: 'legacy', data: '{}'}], {id: 317, playerName: 'alice'}, 'order');
declare const recovered: NonNullable<typeof snapshot>;
const amount: string = recovered.makerAmount;
const stake: number = recovered.stakeUsdc;
const maker: string | undefined = recovered.makerAddress;
// @ts-expect-error The existing recovery result is synchronous.
const pending: Promise<PmSubmission | null> = recoverPmSubmissionFromLogs([], {}, 'order');
// @ts-expect-error Recovery requires an evidence sequence.
recoverPmSubmissionFromLogs({}, {}, 'order');
// @ts-expect-error Private log credentials are not exposed by the snapshot.
const signature: string = recovered.signature;
void [snapshot, amount, stake, maker, pending, signature];
