import type { IncomingMessage, ServerResponse } from 'node:http';
/** Retained argument is deliberately ignored: the retired endpoint never reads private keys. */
export function handlePolymarketClobL1ApiCreds(req: IncomingMessage, res: ServerResponse, readJsonBody?: unknown): Promise<true>;
