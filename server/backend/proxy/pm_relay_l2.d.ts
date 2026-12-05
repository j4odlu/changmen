import type { HttpIdentityRequest } from "../core/auth/http_identity.js";

type PmRelayL2Options = { method?: unknown; targetUrl: unknown; body?: string };
type PmRelayL2Result = null | { headers: Record<string, unknown> } | { error: { status: number; msg: string } };

export function resolvePmRelayL2Headers(req: HttpIdentityRequest, options: PmRelayL2Options): Promise<PmRelayL2Result>;
