import type { RuntimeVersion, SourceVersion } from "@changmen/storage/runtime_version";

type SourceIdentity = { commit?: unknown; sourceFingerprint?: unknown };
type DatabaseObservation = { migrationVersion: null; migrationTracking: "untracked"; status: "observed" | "unavailable"; schemaFingerprint: string | null; observedAt?: string };
type ReaderOptions<Running, Workspace> = { running: Running; source: () => Workspace; pool?: () => unknown; now?: () => number };
type RuntimeReport<Running, Workspace, Database> = { backend: Running; workspace: Workspace | null; restartRequired: boolean | null; database: Database };

/** [changmen 扩展] 运行身份是模块加载时的快照；后续 Git 更新不能冒充进程重启。 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabaseSchemaObserver, createConfiguredDatabaseSchemaObserver } from "@changmen/db/runtime_schema.js";
import { captureRuntimeVersion, readSourceVersion } from "@changmen/storage/runtime_version";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
export const backendRuntimeVersion = captureRuntimeVersion(path.resolve(root), "backend");
export function createRuntimeVersionReader<Running extends SourceIdentity, Workspace extends SourceIdentity | null | undefined, Database>(options: ReaderOptions<Running, Workspace> & { database: () => Database }): () => Promise<RuntimeReport<Running, Workspace, Awaited<Database>>>;
export function createRuntimeVersionReader<Running extends SourceIdentity, Workspace extends SourceIdentity | null | undefined>(options: ReaderOptions<Running, Workspace> & { database?: undefined }): () => Promise<RuntimeReport<Running, Workspace, DatabaseObservation>>;
export function createRuntimeVersionReader({ running, source, pool, now = Date.now, database = createDatabaseSchemaObserver({ pool, now } as { pool?: () => unknown; now?: () => number }) }: ReaderOptions<SourceIdentity, SourceIdentity | null | undefined> & { database?: () => unknown }): () => Promise<RuntimeReport<SourceIdentity, SourceIdentity | null | undefined, unknown>> {
  return async () => {
    let workspace: SourceIdentity | null | undefined = null;
    try { workspace = source(); } catch { /* identity failure never exposes paths or errors */ }
    return { backend: running, workspace, restartRequired: workspace?.sourceFingerprint && running.sourceFingerprint ? running.sourceFingerprint !== workspace.sourceFingerprint : null, database: await database() };
  };
}
export const readRuntimeVersion = createRuntimeVersionReader({
  running: backendRuntimeVersion, source: () => readSourceVersion(path.resolve(root), "backend"),
  database: createConfiguredDatabaseSchemaObserver() as () => Promise<DatabaseObservation>,
});
