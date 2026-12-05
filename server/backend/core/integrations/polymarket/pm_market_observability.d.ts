/** Read-only diagnostic output. Probe-specific payloads retain their raw upstream values. */
export interface MarketProbeStep {
  name: string;
  ok: boolean | null;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  hub?: unknown;
  [field: string]: unknown;
}
export interface PmMarketObservabilitySnapshot {
  status: "ok" | "degraded";
  checkedAt: string;
  timeoutMs: number;
  upstream: {
    clobOrigin: string;
    marketWsUrl: string;
    dns: { clob: MarketProbeStep; marketWs: MarketProbeStep };
    marketWs: { tcp: MarketProbeStep; tls: MarketProbeStep };
    clob: { origin: string; time: MarketProbeStep; book: MarketProbeStep };
  };
  hub: {
    source: "process" | "local" | "public" | "local-failed" | "public-failed";
    localUrl: string;
    publicUrl: string;
    process: unknown;
    local: MarketProbeStep | null;
    public: MarketProbeStep | null;
    selected: unknown;
  };
  summary: {
    failedChecks: string[];
    activeClients: number;
    subscribedAssets: number;
    upstreamConnected: boolean;
    pendingMaxAgeMs: number;
    softSkipTotal: number;
    hardSkipTotal: number;
    bookProbeEnabled: boolean;
  };
}
export function buildPmMarketObservabilitySnapshot(opts?: { timeoutMs?: unknown }): Promise<PmMarketObservabilitySnapshot>;
