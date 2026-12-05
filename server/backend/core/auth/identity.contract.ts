import { authenticateIdentity } from "./identity.ts";
import type { IdentityInput, IdentityDependencies, CredentialIdentityResult, BrowserIdentitySession } from "./identity.ts";

const cookie: BrowserIdentitySession = { id: "browser", userId: "owner", jwtSessionId: "epoch" };
const deps: IdentityDependencies = {
  authResolveBrowserSession: async () => cookie,
  authGetUserStatus: () => ({ userId: "owner", loginEpoch: "epoch" }),
  authorizeClientCertificate: async () => null,
  recordAuthAudit: () => Promise.resolve(),
};
const authenticate: (input: IdentityInput, deps: IdentityDependencies) => Promise<CredentialIdentityResult> = authenticateIdentity;
const result: Promise<CredentialIdentityResult> = authenticateIdentity({ browserSessionToken: "opaque", protocol: "cookie", audit: { clientIp: "127.0.0.1" } }, deps);
void [authenticate, result];
// @ts-expect-error Typed credential values are text.
authenticateIdentity({ token: 7 }, deps);
// @ts-expect-error Fresh lookup flags at typed call sites are boolean.
authenticateIdentity({ token: "jwt", fresh: "true" }, deps);
// @ts-expect-error The token lookup must be callable.
const invalidDeps: IdentityDependencies = { authGetUserStatus: 7 };
// @ts-expect-error The result is asynchronous.
const syncResult: CredentialIdentityResult = authenticateIdentity({}, deps);
// @ts-expect-error Missing fields are not promoted to a guaranteed successful user identity.
const guaranteedUser: (input: IdentityInput, deps: IdentityDependencies) => Promise<{ userId: string }> = authenticateIdentity;
void [invalidDeps, syncResult, guaranteedUser];
