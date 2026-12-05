import type { PlatformMatchBuckets, PlatformMatchInput } from "../compose/normalize/types.ts";

export type ClientLinkField = "ClientMatchId" | "client_match_id" | "match_id";
export type VenueMatchRow = Omit<PlatformMatchInput, ClientLinkField>;
type BucketRow<T> = T extends readonly (infer R)[] ? R : T extends Readonly<Record<string, infer R>> ? R : never;
type WithoutClientLinks<T> = T extends object ? { -readonly [K in keyof T as K extends ClientLinkField ? never : K]: T[K] } : never;

/** Null buckets may be omitted; array buckets become dictionaries of copied rows. */
export type VenuesOnlyMatches<T> = {
  -readonly [P in keyof NonNullable<T>]?: Record<string, WithoutClientLinks<BucketRow<NonNullable<NonNullable<T>[P]>>>>;
};

export interface VenuesOnlySnapshotInput {
  readonly matches?: PlatformMatchBuckets | null;
  readonly matchesRaw?: unknown;
  readonly [key: string]: unknown;
}

type ResetField = "matches" | "matchesRaw" | "clientRows" | "alignClientRows" | "platformBindingsByClientId" | "platformOverrides" | "_fromVenuesOnly";

/** Extra fields and nested data retain the input types and their existing shared references. */
export type VenuesOnlySnapshot<T extends VenuesOnlySnapshotInput> = Omit<T, ResetField> & {
  matches: VenuesOnlyMatches<T["matches"]>;
  matchesRaw: "matchesRaw" extends keyof T ? T["matchesRaw"] : undefined;
  clientRows: never[];
  alignClientRows: never[];
  platformBindingsByClientId: null;
  platformOverrides: Record<string, never>;
  _fromVenuesOnly: true;
};
