import type { IncomingMessage, ServerResponse } from "node:http";
export declare function handleV4Request(req: IncomingMessage, res: ServerResponse, urlPath?: unknown): Promise<boolean>;
