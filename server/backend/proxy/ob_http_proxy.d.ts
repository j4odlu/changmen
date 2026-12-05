import type { IncomingMessage, ServerResponse } from "node:http";

export function tryObHttpProxy(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
