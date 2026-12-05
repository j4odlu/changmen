/** Existing DB writes used by manual merge; implementation and SQL stay in @changmen/db. */
declare module "@changmen/db" {
  export function reassignPlatformMatchIds(fromId: number, toId: number): Promise<void>;
  export function deleteClientMatchRow(id: number): Promise<void>;
}
