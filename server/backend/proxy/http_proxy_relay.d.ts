import type { IncomingMessage, ServerResponse } from "node:http";

export const RELAY_PATH: "/esport/http-relay";
export function tryHttpProxyRelay(req: IncomingMessage, res: ServerResponse, baseOrigin: string): Promise<boolean>;
