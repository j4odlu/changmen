/** Existing team-map revision read boundary; implementation and SQL remain in @changmen/db. */
declare module "@changmen/db" {
  export function fetchTeamMapsRevision(): Promise<string>;
}
