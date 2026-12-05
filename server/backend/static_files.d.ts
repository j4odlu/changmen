import type { IncomingMessage, ServerResponse } from "node:http";

type StaticOptions = { publicDir: string; webDir: string; matcherDir?: string };
type StaticHandler = (req: IncomingMessage, res: ServerResponse) => void;

export function isFastStaticRequest(urlPath: string, method: string | undefined): boolean;
export function createStaticHandler(options: StaticOptions): StaticHandler;
