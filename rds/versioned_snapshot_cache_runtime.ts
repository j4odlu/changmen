export interface VersionedSnapshot { version: unknown; rows: readonly unknown[] }
type Awaitable<T> = T | PromiseLike<T>;
export interface VersionedSnapshotCacheOptions<T extends VersionedSnapshot> {
  readMeta: () => Awaitable<{ version?: unknown } | null | undefined>;
  readSnapshot: () => Awaitable<T | null | undefined>;
  maxAgeMs?: number;
  now?: () => number;
}
export interface VersionedSnapshotCache<T extends VersionedSnapshot> {
  load(): Promise<T | null>;
  invalidate(): void;
  peek(): T | null;
  stats(): { version: unknown; loadedAt: number; generation: number; count: number };
}

/** A version belongs to the rows read with it. Invalidation fences in-flight reads. */
export function createVersionedSnapshotCache<T extends VersionedSnapshot>({ readMeta, readSnapshot, maxAgeMs = 90_000, now = Date.now }: VersionedSnapshotCacheOptions<T>): VersionedSnapshotCache<T> {
  let current: T | null = null, loadedAt = 0, generation = 0, flight: Promise<T | null> | null = null;
  const copy: (value: T | null | undefined) => T | null = value => value == null ? null : structuredClone(value);
  async function refresh(): Promise<T | null> {
    for (;;) {
      const started = generation;
      const meta = await readMeta();
      if (started !== generation) continue;
      if (current && meta?.version && current.version === meta.version && now() - loadedAt < maxAgeMs)
        return current;
      const snapshot = await readSnapshot();
      if (started !== generation) continue;
      if (!snapshot) return current;
      if (!Array.isArray(snapshot.rows) || !snapshot.version)
        throw new Error("Invalid client match snapshot");
      current = copy(snapshot);
      loadedAt = now();
      return current;
    }
  }
  function load(): Promise<T | null> {
    const started = generation;
    if (!flight) flight = refresh().finally(() => { flight = null; });
    // Also fence the gap between refresh completion and delivery to its callers.
    return flight.then(value => started === generation ? copy(value) : load());
  }
  return {
    load,
    invalidate() { generation++; current = null; loadedAt = 0; },
    peek: () => copy(current),
    stats: () => ({ version: current?.version || "", loadedAt, generation, count: current?.rows.length || 0 }),
  };
}
