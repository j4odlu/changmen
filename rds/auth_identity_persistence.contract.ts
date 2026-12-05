import { authSignIn, authGetUserStatus, authSignOutBrowserSession, recordAuthAudit } from "./rds/auth_store.js";
const login = authSignIn("user", "synthetic", { certCn: "user" }, { browserSession: true, validateProfile: async profile => { const name: string = profile.userName; void name; } });
const status = authGetUserStatus("synthetic", { fresh: true });
const logout = authSignOutBrowserSession({ id: "session", userId: "owner", jwtSessionId: "epoch" });
const audited: Promise<boolean> = recordAuthAudit({ userId: "owner", reasonCode: "synthetic" });
void [login, status, logout, audited];
// @ts-expect-error fresh is a boolean option
authGetUserStatus("synthetic", { fresh: "true" });
// @ts-expect-error profile validation must be callable
authSignIn("user", "synthetic", {}, { validateProfile: true });
// @ts-expect-error logout identity is an object
authSignOutBrowserSession("session");
