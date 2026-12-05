import type { PolymarketBuilderCredentials } from './relayer_config.js';
import type { PolymarketRelayerSignResult } from './relayer_sign.js';
export interface RawRelayerSignPayload { method?: unknown; path?: unknown; body?: unknown; timestamp?: unknown }
export interface PolymarketBuilderHeaders extends Record<string, string> {
  POLY_BUILDER_API_KEY: string;
  POLY_BUILDER_PASSPHRASE: string;
  POLY_BUILDER_SIGNATURE: string;
  POLY_BUILDER_TIMESTAMP: string;
}
export function signPolymarketRelayerRequestUnified(payload?: unknown): Promise<PolymarketRelayerSignResult>;
export function createPolymarketBuilderHeaders(creds: PolymarketBuilderCredentials, method: string, path: string, body?: string, timestamp?: number): Promise<PolymarketBuilderHeaders>;
