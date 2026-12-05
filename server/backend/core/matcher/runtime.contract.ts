import { installBackendMatcherRuntime } from "./runtime.ts";
import type { BackendMatcherStore } from "./runtime.ts";

const installer: (store: BackendMatcherStore) => void = installBackendMatcherRuntime;
const check = () => {
  installer({
    getCollectorFullSnapshot: () => ({ matches: [] }),
    getCollectorHotSnapshot: () => Promise.resolve({ bets: [] }),
    patchCollectorMatchClientIds: rows => rows,
    getUserByToken: token => Promise.resolve({ token }),
  });
  // @ts-expect-error Host token lookup must remain available to the unified auth adapter.
  installer({ getCollectorFullSnapshot: () => null, getCollectorHotSnapshot: () => null, patchCollectorMatchClientIds: rows => rows });
  // @ts-expect-error Collector snapshot ports are functions.
  installer({ getCollectorFullSnapshot: [], getCollectorHotSnapshot: () => null, patchCollectorMatchClientIds: rows => rows, getUserByToken: () => null });
};
void check;
