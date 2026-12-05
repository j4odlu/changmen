export declare function groupHomeTsFromRaw(group?: readonly unknown[] | null): number;
export declare function groupRawOrdersForProfit<T>(orders?: readonly T[] | null): T[][];
export declare function forEachBookedProfitGroup<T>(orders: readonly T[] | null | undefined, fn: (group: T[], homeKey: string) => unknown): void;
