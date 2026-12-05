import { accountRecordToPlayerPatch, mergeJsonbAccountIntoPlayerPatch, playerRowToAccountRecord, readVenueMemberIdFromRecord } from "./player_account_record.js";
import type { AccountRecord, PlayerAccountPatch, PlayerAccountRow } from "./player_account_projection.ts";

declare const untrusted: unknown;
declare const row: PlayerAccountRow;
const member: string = readVenueMemberIdFromRecord(untrusted);
const patch: PlayerAccountPatch = accountRecordToPlayerPatch(untrusted);
const merged: PlayerAccountPatch = mergeJsonbAccountIntoPlayerPatch(untrusted, row);
const wire: AccountRecord | null = playerRowToAccountRecord(row);
const absent: AccountRecord | null = playerRowToAccountRecord();
const rawCredential: unknown = patch.accountData.token;
// @ts-expect-error credentials retain their raw input types and require the caller's validation
const token: string = patch.accountData.token;
// @ts-expect-error source optional extras can keep unnormalized raw values
const venue: string = wire!.venueMemberId;
// @ts-expect-error a missing row returns null
const required: AccountRecord = playerRowToAccountRecord(null);
// @ts-expect-error structured patch values are numeric after the original conversions
const playerId: string = patch.playerId;
void [member, patch, merged, wire, absent, rawCredential, token, venue, required, playerId];
