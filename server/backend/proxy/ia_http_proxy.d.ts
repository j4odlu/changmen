import type { IncomingMessage, ServerResponse } from "node:http";
export function tryIaHttpProxy(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
