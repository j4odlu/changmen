/** Stable JS notification boundary. Payload fields retain their database values until formatting. */
export interface NotificationOrderRow extends Record<string, unknown> {
  user_id?: unknown;
  player_id?: unknown;
  order_id?: unknown;
  provider?: unknown;
  create_at?: unknown;
  createAt?: unknown;
  link?: unknown;
  match?: unknown;
  bet?: unknown;
  item?: unknown;
  status?: unknown;
  bet_money?: unknown;
  odds?: unknown;
  money?: unknown;
}
export interface AdminOrderTelegramInput {
  userName?: unknown;
  playerLabel?: unknown;
  order: NotificationOrderRow;
}
export function linkTypeLabel(link: unknown): "套利" | "单边" | "hash";
export function formatLinkId(link: unknown): string;
export function shouldNotifyOrderCreateAt(createAt: unknown, now?: number): boolean;
export function isExternalLink(link: unknown, provider?: unknown): boolean;
export function shouldNotifyAdminOrder(link: unknown, createAt: unknown, provider?: unknown, now?: number): boolean;
export function formatAdminOrderTelegramBody(input: AdminOrderTelegramInput): string;
export function notifyNewOrdersFromRows(dbRows?: readonly NotificationOrderRow[] | null): Promise<void>;
export function enqueueNewOrdersFromRows(dbRows?: readonly NotificationOrderRow[] | null): void;
