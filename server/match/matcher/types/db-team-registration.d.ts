/** Existing team mapping boundary; queries and write policy remain in @changmen/db. */
declare module "@changmen/db" {
  export function fetchExistingTeamMapKeys(candidates: ReadonlyMap<string, import("./team-registration.ts").TeamRegistrationCandidate>): Promise<ReadonlySet<string>>;
  export function upsertTeamPlatformMaps(rows: readonly import("./team-registration.ts").TeamRegistrationCandidate[], options: { ignoreDuplicates: true }): Promise<void>;
}
