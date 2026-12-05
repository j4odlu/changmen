import type { IncomingMessage, ServerResponse } from "node:http";
export declare function handleCommonApi(req: IncomingMessage, res: ServerResponse, url: unknown): Promise<boolean>;
