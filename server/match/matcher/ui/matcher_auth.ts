import type { MatcherAuthMiddleware, MatcherAuthPort, MatcherAuthRequest, MatcherAuthResolution, MatcherTokenRequest } from "../types/matcher-access.ts";
import { matcherAuthPort } from "../runtime_ports.ts";
import { isMatcherSkipAuthEnabled } from "../lib/auth_config.ts";
export function isMatcherAuthBypassed(): boolean {
  return isMatcherSkipAuthEnabled();
}

export function getRequestToken(req: MatcherTokenRequest): string {
  const header
    = (typeof req.headers.token === "string" && req.headers.token)
      || (typeof req.headers.Token === "string" && req.headers.Token)
      || "";
  if (header)
    return header;
  const auth = req.headers.authorization || req.headers.Authorization;
  if (typeof auth === "string" && /^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  const cookies = parseCookies(req);
  const fromCookie = cookies.app_token;
  return typeof fromCookie === "string" ? fromCookie : "";
}

function parseCookies(req: MatcherTokenRequest): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = req.headers.cookie;
  if (!raw)
    return out;
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0)
      continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export async function resolveMatcherUser(req: MatcherAuthRequest, dependencies?: unknown): Promise<MatcherAuthResolution> {
  if (isMatcherAuthBypassed()) return { user: { userName: "__skip_auth__" }, bypassed: true };
  return (matcherAuthPort() as MatcherAuthPort).resolveMatcherUser(req, dependencies);
}
export function canAccessMatcherUi(user: unknown): boolean { return (matcherAuthPort() as MatcherAuthPort).canAccessMatcherUi(user); }
export async function isMatcherAuthed(req: MatcherAuthRequest): Promise<boolean> {
  const { user, bypassed } = await resolveMatcherUser(req);
  if (bypassed)
    return true;
  if (!user)
    return false;
  return canAccessMatcherUi(user);
}

export function createMatcherAuthMiddleware(): MatcherAuthMiddleware {
  return async (req, res, next) => {
    try {
      const path = req.path || (req.url || "").split("?")[0];
      if (!path.startsWith("/api/") && path !== "/api")
        return next();

      const { user, bypassed, temporary, session } = await resolveMatcherUser(req);
      if (bypassed)
        return next();
      if (temporary) {
        return res.status(503).json({
          ok: false,
          error: "temporary_unavailable",
          message: "登录服务暂时不可用，请稍后重试",
        });
      }
      if (!user) {
        return res.status(401).json({ ok: false, error: "unauthorized", login: "/login" });
      }
      if (!canAccessMatcherUi(user)) {
        return res.status(403).json({ ok: false, error: "forbidden", message: "需要团队长或管理员权限" });
      }
      if (session && !["GET", "HEAD"].includes(req.method as string) && !(matcherAuthPort() as MatcherAuthPort).validSessionCsrf(req, session))
        return res.status(403).json({ ok: false, error: "CSRF_INVALID" });
      return next();
    }
    catch (err) {
      console.error("[matcher] auth error:", (err as { message?: unknown }).message);
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: (err as { message?: unknown }).message });
      }
    }
  };
}
