import { writeClientMatches } from "../compose/io/write.ts";
import type { ComposerWriteOptions, ComposerWriteResult, ComposerWriteTransaction } from "../types/composer-write.ts";
import { writeClientMatchesAsync } from "@changmen/db";
const input = [{ ID: "7", Matchs: { RAY: "r" }, Bets: [{ ID: 10 }] }] as const;
const options: ComposerWriteOptions = { endedRows: [{ ID: 8 }], markEndedIds: [9, "10"], stickyEndedIds: new Set([8]), existingClientRows: [{ id: "7", matchs: { OB: "old" }, title: "existing" }] };
const pending: Promise<ComposerWriteResult> = writeClientMatches(input, 5000, options);
const empty: Promise<ComposerWriteResult> = writeClientMatches(null);
const payload: ComposerWriteTransaction = { activeRows: [], endedRows: [], markEndedIds: [9], builtAt: 5000 };
const persisted: Promise<void> = writeClientMatchesAsync(payload);
async function resultContract() {
  const result = await pending;
  const wrote: true = result.wrote;
  const builtAt: number = result.builtAt;
  // @ts-expect-error This leaf returns commit status, not output match rows.
  result.matches;
  void [wrote, builtAt];
}
// @ts-expect-error Native match input is an array, not an ID.
writeClientMatches(7);
// @ts-expect-error The lifecycle write timestamp is numeric milliseconds.
writeClientMatches(input, "now");
// @ts-expect-error Sticky IDs must be iterable.
writeClientMatches(input, 5000, { stickyEndedIds: 7 });
// @ts-expect-error Source associations are dictionaries, not scalar IDs.
writeClientMatches(input, 5000, { existingClientRows: [{ matchs: 7 }] });
// @ts-expect-error The DB transaction boundary requires separate active and ended rows.
writeClientMatchesAsync({ builtAt: 5000, markEndedIds: [] });
void [empty, persisted, resultContract];
