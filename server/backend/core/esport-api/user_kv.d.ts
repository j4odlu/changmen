/** These are the same mutable registries used by the existing JS entry. */
export declare const ARRAY_KEYS: Set<unknown>;
export declare const OBJECT_KEYS: Set<unknown>;
export interface EmptyObjectValue { success: number; msg: string }
export declare function isArrayKey(key: unknown): boolean;
export declare function isObjectKey(key: unknown): boolean;
export declare function emptyDirectValue(key: unknown): unknown[] | EmptyObjectValue | null;
/** Enumerable payload fields may override success/msg; raw non-objects pass through. */
export declare function wrapObjectDirect(parsed: unknown): unknown;
