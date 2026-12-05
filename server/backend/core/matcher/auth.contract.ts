import type { IncomingMessage } from "node:http";
import type * as boundary from "./auth.js";
import * as implementation from "./matcher_identity.ts";
import { validSessionCsrf } from "../auth/web_session_security.js";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const native: (req: IncomingMessage) => Promise<boundary.MatcherIdentityResult> = implementation.resolveMatcherUser;
const dependencies: boundary.MatcherIdentityDependencies = {
  authBrowserSession: async (_token, _audit) => ({ accessToken: "opaque" }),
  getUserByToken: async token => ({ userName: String(token), role: "leader" }),
};
const host: boundary.MatcherIdentityHost = { getUserByToken: () => null };
const csrf: typeof validSessionCsrf = implementation.validSessionCsrf;
void [entry, reverse, native, dependencies, host, csrf];
// @ts-expect-error Typed request inputs must retain native HTTP headers.
implementation.resolveMatcherUser({});
// @ts-expect-error Legacy hooks must be callable.
const badDependencies: boundary.MatcherIdentityDependencies = { getUserByToken: "lookup" };
// @ts-expect-error Temporary markers are boolean at typed dependency boundaries.
const badRestore: boundary.MatcherIdentityDependencies = { authBrowserSession: () => ({ temporary: "true" }) };
// @ts-expect-error Matcher resolution remains asynchronous.
const synchronous: (req: IncomingMessage) => boundary.MatcherIdentityResult = implementation.resolveMatcherUser;
// @ts-expect-error The bypass marker is always boolean in returned envelopes.
const badResult: boundary.MatcherIdentityResult = { user: null, bypassed: "yes" };
void [badDependencies, badRestore, synchronous, badResult];
