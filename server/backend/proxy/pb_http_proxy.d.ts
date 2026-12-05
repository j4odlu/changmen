import type { IncomingMessage, ServerResponse } from "node:http";

export const PB_PATH_RE: RegExp;
export function isPbApiUrl(url: unknown): boolean;
export function tryPbHttpProxy(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
