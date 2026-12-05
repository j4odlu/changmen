export function parseUsdtToWei(amount?: unknown): bigint {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0)
    throw new Error(`无效买入金额 ${amount}`);
  return BigInt(Math.round(value * 1e6)) * 1_000_000_000_000n;
}

export function resolvePredictChainId(apiBase?: unknown): 56 | 97 {
  return String(apiBase).includes("testnet") ? 97 : 56;
}

export function executableBuyCacheKey(marketId?: unknown, tokenId?: unknown, maxPrice?: unknown): string {
  return `${String(marketId)}:${String(tokenId)}:${Number(maxPrice)}`;
}
