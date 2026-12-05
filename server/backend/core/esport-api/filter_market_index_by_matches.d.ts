/** Values from stored indexes retain the original filtering and conversion rules. */
export declare function collectMatchedSourceIds(matches: unknown, provider: unknown): Set<string>;
export declare function maxClientMatchBuiltAt(matches: unknown): number;
export declare function matchedIdSetStamp(ids: Iterable<unknown>): number;
export declare function resolveFilteredIndexUpdatedAt(diskUpdatedAt: unknown, matches: unknown, matchedIds: Iterable<unknown> | null | undefined): number;
/** Unsupported providers and primitive indexes retain the original pass-through behavior. */
export declare function filterMarketIndexByClientMatches(provider: unknown, index: unknown, matches?: unknown): unknown;
