import type * as boundary from "./login_service.js";
import * as implementation from "./login_usecase.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const deps: boundary.LoginDependencies = {
  db: {
    isAuthConfigured: () => true, recordAuthAudit: () => undefined,
    getClientCertificate: async () => null, authorizeClientCertificate: async () => null,
    authSignIn: async (_name, _password, _audit, options) => { await options.validateProfile({ id: "owner", userName: "river" }); return { userId: "owner", email: "river@example.test" }; },
    insertProfile: async () => true,
  },
  loadProfileById: async () => ({ id: "owner", userName: "river" }),
  assertProfileActive: async () => undefined, touchUserPresence: () => undefined,
  recordUserLastLogin: async () => undefined,
};
const asyncLogin: typeof boundary.login = implementation.login;
void [entry, reverse, deps, asyncLogin];
// @ts-expect-error Transaction profile validation must remain callable and asynchronous.
const badOptions: boundary.LoginTransactionOptions = { browserSession: true, validateProfile: "skip" };
// @ts-expect-error Cookie response writes need the native setHeader capability.
implementation.login({}, deps, "ip", null, "agent", {});
// @ts-expect-error Successful login identities retain string user IDs.
const wrongIdentity: boundary.LoginInfo = { ID: 7, userName: "river", sessionMode: "cookie" };
// @ts-expect-error Login remains asynchronous.
const synchronous: (body: boundary.LoginBody, deps: boundary.LoginDependencies) => boundary.LoginResult = implementation.login;
void [badOptions, wrongIdentity, synchronous];
