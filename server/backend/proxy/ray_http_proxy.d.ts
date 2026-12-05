import type { IncomingMessage, ServerResponse } from "node:http";

export function resolveRayCredentials(): { gateway: string; token: string; origin: string | undefined };
export function tryRayHttpProxy(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
