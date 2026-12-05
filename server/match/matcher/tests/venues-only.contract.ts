import { snapshotFromVenuesOnly } from "../compose/io/venues_only.ts";
import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";

const bets = { odds: [1.8, 2] }, timers = { clock: 7 };
const input = { matches: { OB: { s: { SourceMatchID: "s", ClientMatchId: 7, client_match_id: 8, match_id: 9, metadata: { label: "venue" } } } }, bets, timers, matchesRaw: { raw: true }, extra: { kind: "fixture" }, clientRows: [{ id: 7 }] } as const;
const out = snapshotFromVenuesOnly(input);
const row = out.matches.OB!["s"];
const label: "venue" = row.metadata.label;
const extra: "fixture" = out.extra.kind;
const sameBetsType: typeof bets = out.bets;
const mode: true = out._fromVenuesOnly;
const emptyBinding: null = out.platformBindingsByClientId;
const raw: typeof input.matchesRaw = out.matchesRaw;
const absent: undefined = snapshotFromVenuesOnly({ matches: {} }).matchesRaw;
const matches: PlatformMatchBuckets = out.matches;
// @ts-expect-error Existing client links have been removed from copied venue rows.
row.ClientMatchId;
// @ts-expect-error Historical aliases are also removed.
row.client_match_id;
// @ts-expect-error There are no stored client rows in isolated mode.
out.clientRows.push({ id: 7 });
// @ts-expect-error Isolated overrides are empty.
out.platformOverrides[7] = { OB: "force_aligned" };
// @ts-expect-error Platform buckets cannot be a numeric source ID.
snapshotFromVenuesOnly({ matches: 7 });
void [label, extra, sameBetsType, mode, emptyBinding, raw, absent, matches];
