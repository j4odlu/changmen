/** Values intentionally remain raw except the existing order key and stake conversion. */
export interface PfOrderMapInput {
  orderId: string; betMoney: number;
  odds: unknown; money: unknown; createAt: unknown; match: unknown; bet: unknown; item: unknown; link: unknown;
  pfMarketId: unknown; pfTokenId: unknown; status: unknown; pfSellState: unknown; pfSide: unknown; pfBuyOrderId: unknown;
  pfShares: unknown; pfHoldShares: unknown; pfNotionalUsdt: unknown; pfFillCostUsdt: unknown; pfBookPrice: unknown;
  pfFeeAmountWei: unknown; pfFeeType: unknown; pfFeeUsdt: unknown; pfFeeRateBps: unknown;
}
export function rdsOrderKey(row?: unknown): string;
export function rdsOrderStatus(row?: unknown): unknown;
export function rdsBetMoney(row?: unknown): number;
export function rdsPfHash(row?: unknown): string;
export function rdsPfApiOrderId(row?: unknown): string;
export function rdsAlreadyRefunded(row?: unknown): boolean;
export function rdsToMapInput(row?: unknown): PfOrderMapInput;
export function findPfOrderInList<T>(list?: readonly T[] | null, orderId?: unknown): T | null;
