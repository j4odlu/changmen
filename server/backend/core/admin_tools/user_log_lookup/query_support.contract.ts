import * as native from "./lookup_query_support.ts";
import { toAdminOrderLogPayload, formatLookupReport } from "./payload.js";
import type { LookupQueryUser, LookupObservationQuery } from "@changmen/db";
import type { DirectObservationResult } from "./payload.js";
const userResult: Promise<LookupQueryUser | null> = native.resolveLookupUser(Object.freeze({ userId: "owner", userName: "alice" }));
native.resolveLookupUser(null);
native.resolveLookupUser(undefined);
native.resolveLookupUser({ userId: 123 });
const anchor = { type: "eventId", value: "event-123" };
const exact: Promise<native.ObservationLookupFailure | DirectObservationResult<LookupObservationQuery, typeof anchor>> = native.lookupObservationOnly({ id: "owner" }, anchor, 0, Object.freeze({ eventId: "event-123" }), true);
async function composition() {
  const result = await exact;
  toAdminOrderLogPayload(result);
  formatLookupReport(result);
  if (result.ok) {
    const value: string = result.anchor.value;
    const rawLink: unknown = result.link;
    const legacy: false = result.legacyLogsLoaded;
    void [value, rawLink, legacy];
  } else {
    const error: string = result.error;
    void error;
  }
}
// @ts-expect-error User lookup options must provide named fields.
native.resolveLookupUser(123);
// @ts-expect-error Direct lookup requires the user row, not a user ID string.
native.lookupObservationOnly("owner", anchor);
// @ts-expect-error Observation lookup is asynchronous.
const synchronous: native.ObservationLookupFailure = native.lookupObservationOnly({}, anchor);
void [userResult, composition, synchronous];
