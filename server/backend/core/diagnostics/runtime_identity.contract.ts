import type * as entry from "../shared/runtime_version.js";
import * as native from "./runtime_identity_reader.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const running = { commit: "loaded", sourceFingerprint: "loaded-source", extra: { raw: true } };
const workspace = { commit: "workspace", sourceFingerprint: "workspace-source" };
const read = native.createRuntimeVersionReader({ running, source: () => workspace });
const report = await read();
const identity: typeof running = report.backend;
const source: typeof workspace | null = report.workspace;
const restart: boolean | null = report.restartRequired;
const status: "observed" | "unavailable" = report.database.status;
const fingerprint: string | null = report.database.schemaFingerprint;
const injected = native.createRuntimeVersionReader({ running, source: () => null, database: async () => ({ marker: 42 }) });
const marker: number = (await injected()).database.marker;
const loadedCommit: string | null = native.backendRuntimeVersion.commit;
const defaultReport = await native.readRuntimeVersion();
const observedStatus: "observed" | "unavailable" = defaultReport.database.status;
// @ts-expect-error Reader construction requires a source callback.
native.createRuntimeVersionReader({ running });
// @ts-expect-error The supplied clock remains a callable port.
native.createRuntimeVersionReader({ running, source: () => null, now: 42 });
// @ts-expect-error Explicit null does not select the default database observer.
native.createRuntimeVersionReader({ running, source: () => null, database: null });
// @ts-expect-error Source failures can leave restart status unknown.
const alwaysKnown: boolean = report.restartRequired;
// @ts-expect-error Source failures can leave the workspace null.
const alwaysPresent: typeof workspace = report.workspace;
void [boundary, reverse, identity, source, restart, status, fingerprint, marker, loadedCommit, observedStatus, alwaysKnown, alwaysPresent];
