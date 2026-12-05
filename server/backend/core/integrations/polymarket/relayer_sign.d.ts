import type { PolymarketRelayerAuthMode } from "./relayer_config.js";
export interface PolymarketRelayerPublicStatus { configured: boolean; authMode: PolymarketRelayerAuthMode | null; signSdk: "unified" }
export type PolymarketRelayerSignResult = { ok: true; headers: Record<string, string> } | { ok: false; msg: string };
export function resolvePolymarketRelayerSignSdk(): "unified";
export function signPolymarketRelayerRequest(payload?: unknown): Promise<PolymarketRelayerSignResult>;
export function getPolymarketRelayerPublicStatus(): PolymarketRelayerPublicStatus;
