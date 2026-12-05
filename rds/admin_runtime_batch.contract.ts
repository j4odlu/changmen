import { archiveStaleRows, resolveArchiveSpecs } from "./archive_stale.js";
import { createDatabaseSchemaObserver } from "./runtime_schema.js";
import { getDbMode } from "./db_script.js";
import { createManagedUser, countManagedAdministrators, countManagedTeamMembers } from "./rds/admin_users_store.js";
const mode: "rds" = getDbMode({ CHANGMEN_DB_SCRIPT: "dual" }).script;
const archive = archiveStaleRows({ cutoffMs: 123, scope: "client" });
const schema = createDatabaseSchemaObserver({ pool: () => null, now: () => 1 })();
const adminCount: Promise<number> = countManagedAdministrators();
const memberCount: Promise<number | null> = countManagedTeamMembers("team");
void [mode, archive, schema, adminCount, memberCount, resolveArchiveSpecs("all")];
// @ts-expect-error user creation input is normalized by its business caller
createManagedUser(123, "synthetic", 1);
// @ts-expect-error schema clocks return milliseconds as a number
createDatabaseSchemaObserver({ now: () => "1" });
// @ts-expect-error counts are asynchronous
const count: number = countManagedAdministrators();
void count;
