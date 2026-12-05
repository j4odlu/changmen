import type { ClientMatchWriteInput, ClientMatchWritePayload } from "../compose/write_payload.ts";
import { clientMatchWriteRow, gbTeamIdForWrite } from "../compose/write_payload.ts";

// Compile-only: raw scalar inputs stay opaque; fields actually converted are typed.
const input: ClientMatchWriteInput = {
  ID: "invalid", Title: false, BO: "3", Round: NaN, StartTime: Infinity,
  _clearGbLock: "0", HomeGbTeamId: 0, AwayGbTeamId: "a",
  Matchs: { OB: "o", PB: 0 }, Bets: [{ Map: "0", metadata: { keep: true } }],
  Reverse: ["OB"],
};
const payload: ClientMatchWritePayload<number> = clientMatchWriteRow(input, 123, { endedAt: "invalid" });
const id: number = payload.id;
const title: string = payload.title;
const key: string | null = payload.merge_key;
const endedAt: number | null = payload.ended_at;
const lock: unknown = gbTeamIdForWrite(input, "home");
gbTeamIdForWrite(null, "away");
gbTeamIdForWrite(undefined, "home");
const builtAt = { identity: "keep" };
const generic = clientMatchWriteRow({}, builtAt, { endedAt: false });
const sameBuiltAt: typeof builtAt = generic.built_at;
const genericEnd: number | typeof builtAt | null = generic.ended_at;
clientMatchWriteRow({ Bets: [{ anything: true }] as const }, undefined);
// @ts-expect-error A payload row is required, even though the lock helper accepts null.
clientMatchWriteRow(null, 123);
// @ts-expect-error The build timestamp argument is required by callers.
clientMatchWriteRow({});
// @ts-expect-error Match slots contain scalar IDs, not platform rows.
clientMatchWriteRow({ Matchs: { OB: { id: "o" } } }, 123);
// @ts-expect-error A bet collection retains its array shape.
clientMatchWriteRow({ Bets: {} }, 123);
// @ts-expect-error Explicit null options still throw in the original implementation.
clientMatchWriteRow({}, 123, null);
// @ts-expect-error The public side selector uses the two established sides.
gbTeamIdForWrite({}, "Away");
void [id, title, key, endedAt, lock, sameBuiltAt, genericEnd];
