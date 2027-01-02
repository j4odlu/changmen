export type PmMatchResult = "win" | "lose" | "equal_split" | "split";

export declare function parseNum(v: unknown, fallback?: number): number;
export declare function parseNum<T>(v: unknown, fallback: T): number | Exclude<T, undefined>;
export declare function normalizePmMatchResult(raw: unknown): PmMatchResult | undefined;
