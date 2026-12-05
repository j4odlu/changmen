import type { PlatformMatchIds } from "@changmen/match-identity/types";
import type { ClientMatchWriteInput, ClientMatchWritePayload } from "../compose/write_payload.ts";

/** Full stored rows supply old source associations; wire aliases retain their separate fallback rules. */
export interface ComposerExistingWriteRow {
  readonly id?: unknown;
  readonly ID?: unknown;
  readonly matchs?: PlatformMatchIds | null;
  readonly Matchs?: PlatformMatchIds | null;
  readonly [key: string]: unknown;
}
export interface ComposerWriteOptions {
  endedRows?: readonly ClientMatchWriteInput[] | null;
  markEndedIds?: Iterable<unknown> | null;
  stickyEndedIds?: Iterable<unknown> | null;
  existingClientRows?: readonly ComposerExistingWriteRow[] | null;
}
/** Existing lifecycle transaction: active upserts, new ended rows and lifecycle-only endings. */
export interface ComposerWriteTransaction {
  activeRows: ClientMatchWritePayload<number>[];
  endedRows: ClientMatchWritePayload<number>[];
  markEndedIds: unknown[];
  builtAt: number;
}
export interface ComposerWriteResult {
  wrote: true;
  builtAt: number;
}
