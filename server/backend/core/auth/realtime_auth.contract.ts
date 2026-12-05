import type * as boundary from "./realtime_auth.js";
import * as implementation from "./realtime_channel_auth.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const profile: boundary.RealtimeProfile = { id: "owner", role: "leader", teamId: "team", setting: { Publisher: 1 } };
const nativeSocket: boundary.RealtimeAuthSocket = {
  request: { headers: { origin: "https://native.test" } },
  handshake: { auth: { token: "opaque", protocol: "cookie" }, headers: {} },
  data: {},
};
const auth: (socket: boundary.RealtimeAuthSocket) => Promise<boundary.RealtimeAuthResult> = implementation.authenticateRealtime;
const authorize: (socket: boundary.RealtimeAuthSocket, channel: string, operation: string, message?: string) => Promise<boolean> = implementation.authorizeRealtime;
void [entry, reverse, profile, nativeSocket, auth, authorize];
// @ts-expect-error Both socket header sources are required by the runtime adapter.
const missingHeaders: boundary.RealtimeAuthSocket = { request: { headers: {} }, handshake: {}, data: {} };
// @ts-expect-error Channels at typed callers must be strings.
implementation.authorizeRealtime(nativeSocket, 42, "subscribe");
// @ts-expect-error Publication messages are serialized JSON strings at typed callers.
implementation.authorizeRealtime(nativeSocket, "USER:owner", "publish", { action: "query" });
// @ts-expect-error Permission decisions remain asynchronous.
const synchronous: (socket: boundary.RealtimeAuthSocket) => boolean = implementation.authorizeRealtime;
// @ts-expect-error Failure envelopes cannot also contain successful user data.
const mixed: boundary.RealtimeAuthResult = { code: "AUTH_REQUIRED", user: profile, identity: {} };
void [missingHeaders, synchronous, mixed];
