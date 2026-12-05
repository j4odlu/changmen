// Read-only link helpers already exported by the JS DB facade's diagnostic subpath.
declare module "@changmen/db/order_link_filter.js" {
  export function isManualLink(link: unknown): boolean;
  export function isObSingleLink(link: unknown): boolean;
  export function orderLinkSortKey(link: unknown): number;
}
