import { parseFormBool } from "./parse_form_bool.ts";
import { isEmbeddedMatcher, setEmbeddedMatcher } from "./matcher_mode.ts";
import { rayApiPath, rayApiUrl } from "./ray_paths.ts";
import { ensureWinConsoleUtf8 } from "./win_console_utf8.ts";
import type * as timingBoundary from "./esport_request_timing.js";
import { recordEsportRequest, getEsportRequestTimingSnapshot, resetEsportRequestTimingForTest } from "./esport_request_metrics.ts";
import type * as certificateBoundary from "./client_cert_gate.js";
import * as certificateImplementation from "./client_certificate_gate.ts";
import type { IncomingMessage } from "node:http";

const parse: (value: unknown) => boolean = parseFormBool;
const flag: () => boolean = isEmbeddedMatcher;
const set: (enabled?: boolean) => void = setEmbeddedMatcher;
void [parse, flag, set];
// @ts-expect-error Parsing always returns a boolean.
const text: string = parseFormBool("false");
// @ts-expect-error Runtime mode is a boolean at typed call sites.
setEmbeddedMatcher("false");
void text;

const path: (gateway: unknown, apiPath: unknown) => string = rayApiPath;
const url: (gateway: unknown, apiPath: unknown) => string = rayApiUrl;
const consoleStartup: () => void = ensureWinConsoleUtf8;
void [path, url, consoleStartup];
// @ts-expect-error URL construction returns a string.
const numericUrl: (gateway: unknown, apiPath: unknown) => number = rayApiUrl;
// @ts-expect-error Console startup has no return value.
const textStartup: () => string = ensureWinConsoleUtf8;
void [numericUrl, textStartup];

const recordTiming: typeof timingBoundary.recordEsportRequest = recordEsportRequest;
const readTiming: typeof timingBoundary.getEsportRequestTimingSnapshot = getEsportRequestTimingSnapshot;
const resetTiming: typeof timingBoundary.resetEsportRequestTimingForTest = resetEsportRequestTimingForTest;
const boundaryRecord: (record: typeof timingBoundary.recordEsportRequest) => typeof recordEsportRequest = record => record;
void [recordTiming, readTiming, resetTiming, boundaryRecord];
// @ts-expect-error Timing snapshots retain numeric counters.
const textCounter: () => { counter: string } = getEsportRequestTimingSnapshot;
void textCounter;

const certificateEntry: typeof certificateBoundary = certificateImplementation;
const certificateTypes: typeof certificateImplementation = certificateEntry;
const requestStatus: (req: IncomingMessage) => certificateBoundary.ClientCertStatus = certificateImplementation.readClientCertStatus;
const optionalStatus: (req?: certificateBoundary.ClientCertificateRequest | null) => certificateBoundary.ClientCertStatus = certificateImplementation.readClientCertStatus;
const numericSubject: (subject: number) => string = certificateImplementation.clientCertCnFromSubject;
void [certificateEntry, certificateTypes, requestStatus, optionalStatus, numericSubject];
// @ts-expect-error Certificate fingerprints remain optional text.
const fingerprintNumber: number = certificateImplementation.readClientCertStatus().fingerprint;
// @ts-expect-error Typed requests require HTTP headers.
certificateImplementation.readClientCertStatus({ socket: { remoteAddress: "127.0.0.1" } });
// @ts-expect-error The environment flag returns a boolean.
const flagText: string = certificateImplementation.isCertLoginBindEnabled();
// @ts-expect-error Typed certificate presence is a boolean.
certificateImplementation.certLoginBindError("owner", { hasClientCert: "true" });
void [fingerprintNumber, flagText];
