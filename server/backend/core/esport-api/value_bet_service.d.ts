export interface ValueBetConfig {
  sharpPlatform: string; softPlatforms: string[];
  minEdge: number; kellyMultiplier: number; minOdds: number; maxOdds: number;
}
export interface DiagnosticEdge {
  edge: number; platform: string; side: string; softOdds: number; fairOdds: number;
  sharpHome: unknown; sharpAway: unknown; match: unknown; game: unknown; betName: unknown; map: unknown;
}
export interface ValueBetDiagnostics {
  matchCount: number; totalBets: number; betsWithSharp: number; sharpPct: number;
  platformCoverage: { platform: string; count: unknown; pct: number }[];
  edgeDist: Record<string, number>; topEdges: DiagnosticEdge[]; config: ValueBetConfig;
}
export interface ValueBetDashboard {
  available: boolean; dbAvailable: unknown; signals: unknown; stats: unknown; platformDist: unknown;
  diagnostics: ValueBetDiagnostics; queriedAt: number;
}
export declare function getValueBetDashboard(): Promise<ValueBetDashboard>;
