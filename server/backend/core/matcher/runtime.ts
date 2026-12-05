export interface BackendMatcherStore {
  getCollectorFullSnapshot(): unknown;
  getCollectorHotSnapshot(): unknown;
  patchCollectorMatchClientIds(rows: unknown): unknown;
  getUserByToken(token: unknown): unknown;
}

import { configureMatcherRuntime } from "@changmen/matcher/runtime_ports.js";
import * as dbStore from "../db/store.js";
import * as auth from "./auth.js";
import type { MatcherIdentityRequest, MatcherIdentityDependencies } from "./auth.js";

/** Backend composition adapter. Call after the collector store has been constructed. */
export function installBackendMatcherRuntime(store: BackendMatcherStore): void {
  configureMatcherRuntime({
    getCollectorFullSnapshot: () => store.getCollectorFullSnapshot(),
    getCollectorHotSnapshot: () => store.getCollectorHotSnapshot(),
    patchCollectorMatchClientIds: rows => store.patchCollectorMatchClientIds(rows),
    clientMatchesCommitted: () => dbStore.loadClientMatchesFromDb(),
    removeClientMatch: id => dbStore.removeClientMatchFromMemory(id),
    auth: {
      ...auth,
      resolveMatcherUser: (req: MatcherIdentityRequest, dependencies: MatcherIdentityDependencies | undefined) => auth.resolveMatcherUser(req, dependencies, {
        getUserByToken: (token: unknown) => store.getUserByToken(token),
      }),
    },
  });
}
