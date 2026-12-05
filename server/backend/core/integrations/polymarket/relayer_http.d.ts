import type { IncomingMessage, ServerResponse } from "node:http";
/** The existing handler awaits either a synchronous value or a reader promise. */
export type RelayerBodyReader = (req: IncomingMessage) => unknown;
export function handlePolymarketRelayerSign(req: IncomingMessage, res: ServerResponse, readJsonBody: RelayerBodyReader): Promise<true>;
export function handlePolymarketRelayerStatus(req: IncomingMessage, res: ServerResponse): Promise<true>;
