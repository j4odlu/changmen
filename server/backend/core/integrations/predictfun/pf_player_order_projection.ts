import type {OrderReadRow} from '../../account/order/dto.js';
import type {PfPlayerOrderRow} from './pf_player_account.js';

import { rowToOrder } from "../../account/order_store.js";
import {
  readChangmenCodeFeeRateBps,
  readChangmenCodeFeeShares,
  readChangmenCodeFeeUsdt,
} from "./pf_changmen_code_fee.js";



export function mapPfOrderRows(rows?: readonly OrderReadRow[] | null): PfPlayerOrderRow[] {
  return (rows || []).map((r) => {
    const base = rowToOrder(r);
    const raw: Record<string, unknown> = r.raw && typeof r.raw === "object" && !Array.isArray(r.raw) ? r.raw as Record<string, unknown> : {};
    return {
      ...base,
      pfOrderHash: raw.pfOrderHash ? String(raw.pfOrderHash) : undefined,
      pfApiOrderId: raw.pfApiOrderId ? String(raw.pfApiOrderId) : undefined,
      pfRefundedAt: raw.pfRefundedAt ?? undefined,
      pfMarketId: raw.pfMarketId ? String(raw.pfMarketId) : undefined,
      pfTokenId: raw.pfTokenId ? String(raw.pfTokenId) : undefined,
      pfSharesWei: raw.pfSharesWei ? String(raw.pfSharesWei) : undefined,
      pfShares: raw.pfShares != null ? Number(raw.pfShares) : undefined,
      pfHoldShares: raw.pfHoldShares != null ? Number(raw.pfHoldShares) : undefined,
      pfNotionalUsdt: raw.pfNotionalUsdt != null ? Number(raw.pfNotionalUsdt) : undefined,
      pfFillCostUsdt: raw.pfFillCostUsdt != null ? Number(raw.pfFillCostUsdt) : undefined,
      pfBookPrice: raw.pfBookPrice != null ? Number(raw.pfBookPrice) : undefined,
      pfSellState: raw.pfSellState ? String(raw.pfSellState) : undefined,
      pfSide: raw.pfSide ? String(raw.pfSide) : undefined,
      pfBuyOrderId: raw.pfBuyOrderId ? String(raw.pfBuyOrderId) : undefined,
      pfFeeAmountWei: raw.pfFeeAmountWei ? String(raw.pfFeeAmountWei) : undefined,
      pfFeeType: raw.pfFeeType === "SHARES" || raw.pfFeeType === "COLLATERAL"
        ? raw.pfFeeType
        : undefined,
      pfFeeUsdt: raw.pfFeeUsdt != null && Number.isFinite(Number(raw.pfFeeUsdt))
        ? Number(raw.pfFeeUsdt)
        : undefined,
      pfFeeRateBps: (() => {
        const n = Number(raw.pfFeeRateBps);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      })(),
      pfSellOrderId: raw.pfSellOrderId ? String(raw.pfSellOrderId) : undefined,
      pfSellProceeds: (() => {
        const n = Number(raw.pfSellProceeds);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      })(),
      pfChangmenCodeFeeRateBps: readChangmenCodeFeeRateBps(raw),
      pfChangmenCodeFeeShares: readChangmenCodeFeeShares(raw),
      pfChangmenCodeFeeUsdt: readChangmenCodeFeeUsdt(raw),
      pfLedgerState: raw.pfLedgerState ? String(raw.pfLedgerState) : undefined,
      pfPendingCreditUsdt: (() => {
        const n = Number(raw.pfPendingCreditUsdt);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      })(),
      // 自签门闩：必须回读，否则 sync/settle 会当 house 误入 total_balance
      pfUserSigned: raw.pfUserSigned === true ? true : undefined,
    };
  });
}
