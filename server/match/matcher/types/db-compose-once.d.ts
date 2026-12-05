/** Existing host identity adapter factory; SQL and writes remain owned by @changmen/db. */
declare module "@changmen/db" {
  export function getClientMatchIdAdapter(): import("@changmen/match-identity/types").ClientMatchIdentityAdapter;
}
