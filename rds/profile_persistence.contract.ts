import { writeProfileAsync, insertProfile, persistUserPresence, fetchProfileById, fetchTeams, updateUserRole } from "./rds/profile_store.js";
import type { ProfileRow, TeamRow } from "./profile_persistence.ts";
const saved: Promise<void> = writeProfileAsync("user", { accounts: [], preferences: {} });
const inserted: Promise<boolean> = insertProfile("user", { id: "user", accounts: [] });
const presence: Promise<boolean> = persistUserPresence("user", 1, 2, { onlyIfNewer: true });
const profile: Promise<ProfileRow | null> = fetchProfileById("user");
const teams: Promise<TeamRow[]> = fetchTeams();
const role: Promise<boolean> = updateUserRole("user", "leader");
void [saved, inserted, presence, profile, teams, role];
// @ts-expect-error patches must remain objects
writeProfileAsync("user", "bad patch");
// @ts-expect-error onlyIfNewer is a boolean option
persistUserPresence("user", 1, 2, { onlyIfNewer: "true" });
// @ts-expect-error inserts require a profile object
insertProfile("user", null);
