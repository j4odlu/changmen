import { forceEndClientMatch, clientMatchToHistory } from "../ops/delete_client_match.ts";
import type { ForceEndClientMatchResult } from "../ops/delete_client_match.ts";
import { restoreClientMatch } from "../ops/restore_client_match.ts";
import type { RestoreClientMatchResult } from "../ops/restore_client_match.ts";

const end: Promise<ForceEndClientMatchResult> = forceEndClientMatch("7");
const archive: Promise<ForceEndClientMatchResult> = clientMatchToHistory(7);
const restored: Promise<RestoreClientMatchResult> = restoreClientMatch(null);
async function check() {
  const ended = await end;
  const compatibility: true = ended.archived;
  const deleted: 0 = ended.platformMatchesDeleted;
  const title: string = ended.title;
  const result = await restored;
  if ("alreadyVisible" in result) {
    const merge: null = result.matchMerge;
    // @ts-expect-error A visible no-op response has no reEnded flag.
    void result.reEnded;
    void merge;
  } else {
    const reEnded: boolean = result.reEnded;
    const merge: Readonly<Record<string, unknown>> = result.matchMerge;
    void [reEnded, merge];
  }
  // @ts-expect-error The async operation is not an already-completed result.
  const synchronous: ForceEndClientMatchResult = archive;
  void [compatibility, deleted, title, synchronous];
}
void check;
