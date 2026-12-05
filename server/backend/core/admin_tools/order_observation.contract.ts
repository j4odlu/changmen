import type * as entry from "./order_observation.js";
import * as native from "./order_observation_service.ts";
import type { OrderObservationEvent } from "@changmen/shared/order_observation";
import { delayedPmConfirmation, boundRayOrderConfirmation, progressPrecheck } from "@changmen/shared/order_progress_evidence";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const event: OrderObservationEvent = { version: 1, ownerUserId: "owner", eventId: "event-001", kind: "precheck_started", sequence: 1, linkId: 123, occurredAt: 1000 };
const input = Object.freeze({ status: "available", events: Object.freeze([event]), marker: { raw: true } });
const summary = native.summarizeOrderObservations(input);
const marker: { raw: boolean } = summary.marker;
const originalEvent: OrderObservationEvent = summary.events[0];
const mode: "shadow" = summary.mode;
const evidence: "client_reported" = summary.attempts[0].evidence;
const save: Promise<entry.ObservationSaveResult | null> = native.saveObservationBatch(Object.freeze({ title: "ordinary", data: null }), "owner");
const fallback = native.summarizeOrderObservations({ status: "unavailable", marker: 3, queues: "raw" });
const fallbackMarker: number = fallback.marker;
const overwritten = native.summarizeOrderObservations({ status: "unavailable", mode: 42, issues: null, attempts: "raw" });
const overriddenMode: "shadow" = overwritten.mode;
const progress: entry.ObservationProgress = progressPrecheck([event]);
const pm: entry.ObservationConfirmation | undefined = delayedPmConfirmation([event]);
const ray: entry.ObservationConfirmation | undefined = boundRayOrderConfirmation([event], []);
// @ts-expect-error Batch bodies retain the named-field record boundary.
native.saveObservationBatch(1, "owner");
// @ts-expect-error Observation summary records must remain an array.
native.summarizeOrderObservations(input, {});
// @ts-expect-error The write result is asynchronous.
const synchronous: entry.ObservationSaveResult = native.saveObservationBatch({}, "owner");
void [boundary, reverse, marker, originalEvent, mode, evidence, save, fallbackMarker, overriddenMode, progress, pm, ray, synchronous];
