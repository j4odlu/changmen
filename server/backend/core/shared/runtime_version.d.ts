import type { RuntimeVersion, SourceVersion } from "@changmen/storage/runtime_version";

type SourceIdentity = { commit?: unknown; sourceFingerprint?: unknown };
type DatabaseObservation = { migrationVersion: null; migrationTracking: "untracked"; status: "observed" | "unavailable"; schemaFingerprint: string | null; observedAt?: string };
type ReaderOptions<Running, Workspace> = { running: Running; source: () => Workspace; pool?: () => unknown; now?: () => number };
type RuntimeReport<Running, Workspace, Database> = { backend: Running; workspace: Workspace | null; restartRequired: boolean | null; database: Database };

export const backendRuntimeVersion: RuntimeVersion;
export function createRuntimeVersionReader<Running extends SourceIdentity, Workspace extends SourceIdentity | null | undefined, Database>(options: ReaderOptions<Running, Workspace> & { database: () => Database }): () => Promise<RuntimeReport<Running, Workspace, Awaited<Database>>>;
export function createRuntimeVersionReader<Running extends SourceIdentity, Workspace extends SourceIdentity | null | undefined>(options: ReaderOptions<Running, Workspace> & { database?: undefined }): () => Promise<RuntimeReport<Running, Workspace, DatabaseObservation>>;
export const readRuntimeVersion: () => Promise<RuntimeReport<RuntimeVersion, SourceVersion, DatabaseObservation>>;
