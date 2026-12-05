import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";

export interface BuilderTradeRaw {
  id?: unknown;
  tradeType?: unknown;
  side?: unknown;
  status?: unknown;
  outcome?: unknown;
  price?: unknown;
  size?: unknown;
  sizeUsdc?: unknown;
  feeUsdc?: unknown;
  builderFee?: unknown;
  maker?: unknown;
  owner?: unknown;
  market?: unknown;
  assetId?: unknown;
  transactionHash?: unknown;
  matchTime?: unknown;
  builder?: unknown;
  builderCode?: unknown;
}

export interface BuilderTradeRow {
  id: string;
  tradeType: string;
  side: string;
  status: string;
  outcome: string;
  price: number;
  sizeShares: number;
  sizeUsdc: number;
  feeUsdc: number;
  builderFeeUsdc: number;
  displayFeeUsdc: number;
  maker: string;
  owner: string;
  market: string;
  assetId: string;
  transactionHash: string;
  matchTime: number | null;
  matchTimeIso: string | null;
  builder: string;
}

export interface BuilderTradeSummaryRow {
  side?: unknown;
  sizeUsdc?: unknown;
  feeUsdc?: unknown;
  builderFeeUsdc?: unknown;
}

export interface BuilderTradeSummary {
  tradeCount: number;
  volumeUsdc: number;
  feeUsdc: number;
  builderFeeUsdc: number;
  buyCount: number;
  sellCount: number;
  buyVolumeUsdc: number;
  sellVolumeUsdc: number;
  buyFeeUsdc: number;
  sellFeeUsdc: number;
  buyBuilderFeeUsdc: number;
  sellBuilderFeeUsdc: number;
}

export function amountToNumber(raw?: unknown): number {
  return polymarketDecimalAmount(raw);
}

export function normalizeBuilderTrade(raw?: BuilderTradeRaw | null): BuilderTradeRow {
  const matchSec = Number(raw?.matchTime);
  const feeUsdc = amountToNumber(raw?.feeUsdc);
  const builderFeeUsdc = amountToNumber(raw?.builderFee);
  return {
    id: String(raw?.id ?? ""),
    tradeType: String(raw?.tradeType ?? ""),
    side: String(raw?.side ?? ""),
    status: String(raw?.status ?? ""),
    outcome: String(raw?.outcome ?? ""),
    price: Number(raw?.price) || 0,
    sizeShares: amountToNumber(raw?.size),
    sizeUsdc: amountToNumber(raw?.sizeUsdc),
    feeUsdc,
    /** 协议字段 builderFee；线上常为 0，有值时优先作 Builder 费展示 */
    builderFeeUsdc,
    /** 看板展示用：优先 builderFee，否则 feeUsdc（归因成交上的费用） */
    displayFeeUsdc: builderFeeUsdc > 0 ? builderFeeUsdc : feeUsdc,
    maker: String(raw?.maker ?? ""),
    owner: String(raw?.owner ?? ""),
    market: String(raw?.market ?? ""),
    assetId: String(raw?.assetId ?? ""),
    transactionHash: String(raw?.transactionHash ?? ""),
    matchTime: Number.isFinite(matchSec) ? matchSec * 1000 : null,
    matchTimeIso: Number.isFinite(matchSec) ? new Date(matchSec * 1000).toISOString() : null,
    builder: String(raw?.builder ?? raw?.builderCode ?? ""),
  };
}

export function summarizeBuilderTrades(trades: readonly BuilderTradeSummaryRow[]): BuilderTradeSummary {
  let volumeUsdc = 0;
  let feeUsdc = 0;
  let builderFeeUsdc = 0;
  let buyCount = 0;
  let sellCount = 0;
  let buyVolumeUsdc = 0;
  let sellVolumeUsdc = 0;
  let buyFeeUsdc = 0;
  let sellFeeUsdc = 0;
  let buyBuilderFeeUsdc = 0;
  let sellBuilderFeeUsdc = 0;
  for (const t of trades) {
    const size = Number(t.sizeUsdc) || 0;
    const fee = Number(t.feeUsdc) || 0;
    const builderFee = Number(t.builderFeeUsdc) || 0;
    volumeUsdc += size;
    feeUsdc += fee;
    builderFeeUsdc += builderFee;
    if (t.side === "BUY") {
      buyCount += 1;
      buyVolumeUsdc += size;
      buyFeeUsdc += fee;
      buyBuilderFeeUsdc += builderFee;
    }
    else if (t.side === "SELL") {
      sellCount += 1;
      sellVolumeUsdc += size;
      sellFeeUsdc += fee;
      sellBuilderFeeUsdc += builderFee;
    }
  }
  return {
    tradeCount: trades.length,
    volumeUsdc,
    feeUsdc,
    builderFeeUsdc,
    buyCount,
    sellCount,
    buyVolumeUsdc,
    sellVolumeUsdc,
    buyFeeUsdc,
    sellFeeUsdc,
    buyBuilderFeeUsdc,
    sellBuilderFeeUsdc,
  };
}
