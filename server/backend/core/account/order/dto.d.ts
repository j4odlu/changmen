import type { PositionSellEvent } from "./position_events.js";

export { parseNum, normalizePmMatchResult } from "./order_values.js";

export interface OrderReadRow extends Record<string, unknown> {
  raw?: unknown;
  order_id?: unknown;
  provider?: unknown;
  link?: unknown;
  create_at?: unknown;
  player_id?: unknown;
  bet_money?: unknown;
  money?: unknown;
  odds?: unknown;
  status?: unknown;
}

export interface OrderClientMarket {
  matchId: number;
  betId: number;
  round: number;
  game: string;
  matchTitle: string;
  betName: string;
  startAt?: number;
  marketCode?: string;
  line?: number;
}

/** Base storage fields preserve the existing truthy fallback without normalization. */
export interface OrderProjection {
  OrderID: unknown;
  Link: number;
  Type: unknown;
  Match: unknown;
  Bet: unknown;
  Item: unknown;
  Odds: unknown;
  BetMoney: unknown;
  Money: unknown;
  Status: unknown;
  CreateAt: unknown;
  PlayerID: number;
  Player: { Platform: unknown; UserName: string; Status: unknown };
  RayInternalOrderId?: string;
  ClientMarket?: OrderClientMarket;
  Domain?: string;
  Sport?: string;
  Source?: string;
  PodClientId?: string;
  PodRayMatchId?: string;
  PodMarketCode?: string;
  PodBoardSide?: string;
  PodPmMatchId?: string;
  Game?: string;
  PmTokenId?: string;
  PmOrderType?: "GTC" | "FOK";
  PmShares?: number;
  PmSubmittedPrice?: number;
  PmGtcExecutionId?: string;
  PmGtcBuyShares?: number;
  PmFillPrice?: number;
  PmStakeUsdc?: number;
  PmFeeUsdc?: number;
  PmConditionId?: string;
  PmOrigin?: "changmen" | "external";
  PmAttributedSellShares?: number;
  PmRealizedPnlUsdc?: number;
  PmSellProceeds?: number;
  PmLastSellOrderId?: string;
  PmSellState?: "open" | "partial" | "closed" | "settled";
  PmSide?: "buy" | "sell";
  PmBuyOrderId?: string;
  PmMatchResult?: "Win" | "Lose" | "Split" | "EqualSplit";
  PmSettlement?: unknown;
  PfSide?: "buy" | "sell";
  PfBuyOrderId?: string;
  PfSellState?: "open" | "closing" | "closed" | "settled";
  PfShares?: number;
  PfHoldShares?: number;
  PfNotionalUsdt?: number;
  PfFillCostUsdt?: number;
  PfBookPrice?: number;
  PfTokenId?: string;
  PfMarketId?: string;
  PfSellOrderId?: string;
  PfSellProceeds?: number;
  PfFeeAmountWei?: string;
  PfFeeType?: "SHARES" | "COLLATERAL";
  PfFeeUsdt?: number;
  PfFeeRateBps?: number;
  PfChangmenCodeFeeRateBps?: number;
  PfChangmenCodeFeeShares?: number;
  PfChangmenCodeFeeUsdt?: number;
  PositionEvents?: { sells: PositionSellEvent[] };
}

export type ClientOrderProjection = Omit<OrderProjection,
  "PfFillCostUsdt" | "PfFeeAmountWei" | "PfFeeType" | "PfFeeUsdt" | "PfFeeRateBps" |
  "PfChangmenCodeFeeRateBps" | "PfChangmenCodeFeeShares" | "PfChangmenCodeFeeUsdt">;

export declare function resolveStoredLink(link: unknown, _orderId: unknown, createAt: unknown): number;
export declare function resolvePfHoldSharesFromRaw(raw: unknown): number | undefined;
export declare function rowToOrder(r: OrderReadRow): OrderProjection;
export declare function scrubClientOrder(order: OrderProjection): ClientOrderProjection;
export declare function scrubClientOrder(order: unknown): unknown;
export declare function toClientOrder(r: OrderReadRow): ClientOrderProjection;
