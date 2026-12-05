/** Host integration. Matcher never imports backend internals; absent auth fails closed. */
export interface MatcherRuntimePorts {
  getCollectorFullSnapshot?: (() => unknown) | null;
  getCollectorHotSnapshot?: (() => unknown) | null;
  patchCollectorMatchClientIds?: ((rows: unknown) => unknown) | null;
  clientMatchesCommitted?: (() => unknown) | null;
  removeClientMatch?: ((id: number) => unknown) | null;
  auth?: unknown;
  readonly [key: string]: unknown;
}

export interface MatcherCollectorRuntime {
  getCollectorFullSnapshot(): unknown;
  getCollectorHotSnapshot(): unknown;
  patchCollectorMatchClientIds(rows: unknown): unknown;
}

let embedded = false;
let ports: MatcherRuntimePorts = {};
export function configureMatcherRuntime(next: MatcherRuntimePorts | null = {}): void { ports = { ...next }; }
export function setEmbeddedMatcher(enabled = true): void { embedded = !!enabled; }
export function isEmbeddedMatcher(): boolean { return embedded; }
export const collectorRuntime: MatcherCollectorRuntime = {
  getCollectorFullSnapshot: () => ports.getCollectorFullSnapshot?.(),
  getCollectorHotSnapshot: () => ports.getCollectorHotSnapshot?.(),
  patchCollectorMatchClientIds: rows => ports.patchCollectorMatchClientIds?.(rows),
};
export async function publishCommittedClientMatches(): Promise<void> {
  await ports.clientMatchesCommitted?.();
}
export function removeClientMatchFromMemory(id: number): void { ports.removeClientMatch?.(id); }
export function matcherAuthPort(): unknown {
  if (!ports.auth) throw new Error("Matcher host authentication is not configured");
  return ports.auth;
}
