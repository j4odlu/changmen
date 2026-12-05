import type { MatcherRuntimePorts } from "../runtime_ports.ts";
import { configureMatcherRuntime, collectorRuntime, matcherAuthPort, publishCommittedClientMatches, removeClientMatchFromMemory, setEmbeddedMatcher, isEmbeddedMatcher } from "@changmen/matcher/runtime_ports.js";

const host: MatcherRuntimePorts = {
  getCollectorFullSnapshot: () => ({ hasMatches: true }),
  patchCollectorMatchClientIds: rows => rows,
  clientMatchesCommitted: async () => ({ revision: 7 }),
  removeClientMatch: id => id,
  auth: { marker: "opaque host capability" },
  extraMetadata: 7,
};
configureMatcherRuntime(host);
configureMatcherRuntime(null);
configureMatcherRuntime();
const snapshot: unknown = collectorRuntime.getCollectorFullSnapshot();
const patched: unknown = collectorRuntime.patchCollectorMatchClientIds([{ ID: 7 }]);
const auth: unknown = matcherAuthPort();
const committed: Promise<void> = publishCommittedClientMatches();
const removed: void = removeClientMatchFromMemory(7);
setEmbeddedMatcher();
const embedded: boolean = isEmbeddedMatcher();
// @ts-expect-error Non-callable injected callbacks are invalid at the typed boundary.
configureMatcherRuntime({ getCollectorFullSnapshot: 7 });
// @ts-expect-error Memory removal receives a numeric client match ID.
removeClientMatchFromMemory("7");
// @ts-expect-error Publication awaits but discards the host callback's returned value.
const returned: Promise<number> = publishCommittedClientMatches();
// @ts-expect-error Opaque auth capabilities must be narrowed before calling members.
auth.resolveMatcherUser({});
void [snapshot, patched, auth, committed, removed, embedded, returned];
