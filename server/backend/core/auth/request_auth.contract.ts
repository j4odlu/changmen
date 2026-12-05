import type * as boundary from "./request_auth.js";
import * as implementation from "./request_auth_resolver.ts";

const entry: typeof boundary = implementation;
const implementationTypes: typeof implementation = entry;
const profile = { id: "owner", userName: "owner", setting: { BetTarget: true } };
const deps: boundary.RequestAuthDependencies<typeof profile> = {
  authResolveBrowserSession: async () => ({ userId: "owner", id: "browser", jwtSessionId: "epoch" }),
  authGetUserStatus: async () => ({ userId: "owner", loginEpoch: "epoch" }),
  getProfileById: () => profile,
  loadProfileById: async () => null,
};
const result: Promise<boundary.RequestAuthResult<typeof profile>> = implementation.resolveRequestAuth({ action: "Http", protocol: ["cookie"], browserSessionToken: "opaque" }, deps);
const failure: boundary.AuthFailure = implementation.authFailure("AUTH_REQUIRED");
const audit: (userId: unknown, code: unknown, now?: number) => boolean = implementation.shouldAuditAccessFailure;
void [entry, implementationTypes, result, failure, audit];
// @ts-expect-error Typed action names are required text.
implementation.resolveRequestAuth({ action: 7 }, deps);
// @ts-expect-error Profile lookup is required for non-retired request actions.
const missingProfile: boundary.RequestAuthDependencies<typeof profile> = { authGetUserStatus: async () => ({}) };
// @ts-expect-error Audit timestamps at typed call sites are numeric.
implementation.shouldAuditAccessFailure("owner", "code", "1000");
// @ts-expect-error Failure envelopes do not represent successful responses.
const success: { success: 1 } = implementation.authFailure("AUTH_REQUIRED");
// @ts-expect-error Profile result fields remain tied to their injected profile type.
const wrongProfile: Promise<boundary.RequestAuthResult<{ id: number }>> = implementation.resolveRequestAuth({ action: "Http" }, deps);
void [missingProfile, success, wrongProfile];
