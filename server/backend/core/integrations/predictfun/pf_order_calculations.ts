type OrderAckView = {success?: unknown; data?: {orderId?: unknown} | null};



export function isValidPredictClobPrice(value?: unknown): boolean {
  return Number.isFinite(value) && (value as number) > 0 && (value as number) < 1;
}


/** 协议金额 wei(1e18) → 小数 */
export function weiToDecimal18(wei?: unknown): number {
  try {
    return Number(BigInt(String(wei ?? "0"))) / 1e18;
  }
  catch {
    return 0;
  }
}


export function decimal18ToWei(amount?: unknown): bigint {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0)
    throw new Error(`无效份额 ${amount}`);
  return BigInt(Math.round(value * 1e18));
}


export function isPredictFunOrderAccepted(result?: unknown): boolean {
  if (!(result as OrderAckView)?.success)
    return false;
  return String((result as OrderAckView).data?.orderId ?? "").trim().length > 0;
}


/** 无 pfSharesWei 的旧买单：用本金/买入价估份额 */
export function estimatePfSharesWei(betMoney?: unknown, bookPrice?: unknown): bigint {
  const stake = Number(betMoney);
  const price = Number(bookPrice);
  if (!(stake > 0) || !(price > 0 && price < 1))
    return 0n;
  return decimal18ToWei(stake / price);
}
