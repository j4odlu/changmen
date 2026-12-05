import type { StartMatcherLoopResult, StopMatcherLoopResult } from "./matcher-loop.ts";

export type StartMatcherProcessResult =
  | (StartMatcherLoopResult & { source: "embedded" })
  | { ok: true; pid: number | null; source: "embedded"; warning: string }
  | { ok: false; error: string; pid?: number; source?: "embedded" };

export type StopMatcherProcessResult =
  | (StopMatcherLoopResult & { source: "embedded" })
  | { ok: false; error: string; pid?: number };
