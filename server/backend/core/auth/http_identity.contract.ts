import type { IncomingMessage } from "node:http";
import type * as boundary from "./http_identity.js";
import * as implementation from "./http_request_identity.ts";

const entry: typeof boundary = implementation;
const implementationTypes: typeof implementation = entry;
const readNative: (req: IncomingMessage) => string = implementation.readAccessToken;
const authenticateNative: (req: IncomingMessage) => Promise<boundary.HttpIdentityResult> = implementation.requireHttpUser;
const overrides: boundary.HttpIdentityDependencies = {
  authGetUserStatus: async () => ({ userId: "owner", loginEpoch: "epoch" }),
  getProfileById: () => ({ id: "owner", userName: "owner" }),
};
const token: string = implementation.readAccessToken({ headers: { authorization: "Bearer opaque" } });
void [entry, implementationTypes, readNative, authenticateNative, overrides, token];
// @ts-expect-error Native header fields are required at typed call sites.
implementation.readAccessToken({});
// @ts-expect-error CSRF options at typed call sites are boolean.
const badOptions: boundary.HttpIdentityOptions = { alwaysCsrf: "true" };
// @ts-expect-error Authentication results are asynchronous.
const sync: (req: IncomingMessage) => boundary.HttpIdentityResult = implementation.requireHttpUser;
// @ts-expect-error Error statuses retain the existing finite HTTP status set.
const unexpectedStatus: boundary.HttpIdentityFailure = { status: 200, body: { error: "failure", code: "AUTH_REQUIRED" } };
// @ts-expect-error Overrides must provide callable token lookup methods.
const badOverride: boundary.HttpIdentityDependencies = { authGetUserStatus: 7 };
void [badOptions, sync, unexpectedStatus, badOverride];
