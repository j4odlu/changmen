/** Diagnostic side channel only; account handlers do not depend on evidence implementation types. */
export interface ObservationSaveResult { ok: boolean; info?: { accepted: unknown }; msg?: unknown }
/** Raw replay values are deliberately not normalized by the summarizer. */
export interface ObservationEvidenceEvent {
  eventId?: unknown; kind?: unknown; sequence?: unknown; occurredAt?: unknown;
  ownerUserId?: unknown; executionId?: unknown; provider?: unknown; accountId?: unknown; target?: unknown;
  attemptId?: unknown; linkId?: unknown; queueId?: unknown; source?: unknown; outcome?: unknown;
}
export interface ObservationSummaryQuery { status?: unknown; events: readonly ObservationEvidenceEvent[]; truncated?: unknown }
export interface ObservationProofRecord {
  orderId: string; provider: string; accountId?: number; linkId?: number; status: string; shares?: number; side?: string;
}
export interface ObservationProof {
  rule: string; ruleVersion: 1; events: Readonly<ObservationEvidenceEvent>[]; records: Readonly<ObservationProofRecord>[]; missing: boolean;
}
export interface ObservationProgress { label: string; proof: ObservationProof }
export interface ObservationConfirmation {
  label: string; tone: "warning" | "success" | "danger" | "pending"; basis: string;
  event?: ObservationEvidenceEvent; orderId?: string; proof: ObservationProof;
}
export interface ObservationAttempt {
  attemptId: unknown; events: ObservationEvidenceEvent[]; findings: string[]; evidence: "client_reported";
  confirmation?: ObservationConfirmation;
  progress: { precheck?: ObservationProgress; submission?: ObservationProgress; binding?: ObservationProgress };
}
export interface ObservationQueue { queueId: unknown; events: ObservationEvidenceEvent[]; findings: string[] }
export type SummarizedObservations<Q> = Omit<Q, "mode" | "issues" | "attempts" | "queues"> & {
  mode: "shadow"; issues: string[]; attempts: ObservationAttempt[];
  /** Available queries get queue diagnostics; unavailable queries retain any raw queues field. */
  queues?: unknown;
};
export declare function saveObservationBatch(body: Record<string, unknown>, userId: unknown): Promise<ObservationSaveResult | null>;
export declare function summarizeOrderObservations<Q extends Record<string, unknown>>(query: Q, records?: readonly unknown[]): SummarizedObservations<Q>;
