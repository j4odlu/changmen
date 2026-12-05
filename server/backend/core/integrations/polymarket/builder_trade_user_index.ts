import { collectPolymarketUserAddresses, parsePolymarketTokenConfig } from "./clob_l2.js";

export interface BuilderIndexAccount {
  provider?: unknown;
  token?: unknown;
  walletAddress?: unknown;
  address?: unknown;
  funder?: unknown;
  funderAddress?: unknown;
  venueMemberId?: unknown;
  venueId?: unknown;
}

export interface BuilderIndexProfile {
  user_name?: unknown;
  userName?: unknown;
  accounts?: unknown;
}

export interface BuilderIndexPlayerRow {
  user_name?: unknown;
  account_data?: unknown;
  venue_member_id?: unknown;
}

export interface BuilderTradeUserIndexInput {
  playerRows?: readonly BuilderIndexPlayerRow[];
  profiles?: readonly BuilderIndexProfile[];
}

export interface BuilderTradeUserIndex {
  byAddress: Map<string, string>;
  byOwner: Map<string, string>;
}

export interface BuilderTradeUserLookup {
  owner?: unknown;
  maker?: unknown;
}

function normalizeEthAddress(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(s) ? s : "";
}

export function buildPolymarketAddressUserIndex(profiles: readonly BuilderIndexProfile[] = []): Map<string, string> {
  const out = new Map<string, string>();
  for (const profile of profiles) {
    const userName = String(profile.user_name ?? profile.userName ?? "").trim();
    if (!userName)
      continue;
    const accounts: (BuilderIndexAccount | null | undefined)[] = Array.isArray(profile.accounts) ? profile.accounts : [];
    for (const acc of accounts) {
      if (String(acc?.provider ?? "").trim().toLowerCase() !== "polymarket")
        continue;
      indexPolymarketAccountCredentials(userName, acc, out, null);
    }
  }
  return out;
}

function indexPolymarketAccountCredentials(userName: string, acc: BuilderIndexAccount | null | undefined, byAddress: Map<string, string> | null, byOwner: Map<string, string> | null): void {
  const config = parsePolymarketTokenConfig(acc?.token);
  for (const addr of collectPolymarketUserAddresses(config)) {
    if (byAddress)
      byAddress.set(addr, userName);
  }
  for (const raw of [
    acc?.walletAddress,
    acc?.address,
    acc?.funder,
    acc?.funderAddress,
    config?.walletAddress,
    config?.address,
    config?.funder,
    config?.funderAddress,
  ]) {
    const addr = normalizeEthAddress(raw);
    if (addr && byAddress)
      byAddress.set(addr, userName);
  }
  if (!byOwner)
    return;
  const apiCreds = config?.apiCreds && typeof config.apiCreds === "object"
    ? config.apiCreds
    : config;
  for (const raw of [
    apiCreds?.apiKey,
    apiCreds?.key,
    apiCreds?.api_key,
    config?.apiKey,
    config?.key,
    acc?.venueMemberId,
    acc?.venueId,
  ]) {
    const key = String(raw ?? "").trim().toLowerCase();
    if (key)
      byOwner.set(key, userName);
  }
}

export function buildPolymarketTradeUserIndex({ playerRows = [], profiles = [] }: BuilderTradeUserIndexInput = {}): BuilderTradeUserIndex {
  const byAddress = new Map<string, string>();
  const byOwner = new Map<string, string>();

  for (const row of playerRows) {
    const userName = String(row.user_name ?? "").trim();
    if (!userName)
      continue;
    const acc = row.account_data && typeof row.account_data === "object"
      ? row.account_data as BuilderIndexAccount
      : {};
    indexPolymarketAccountCredentials(
      userName,
      {
        ...acc,
        venueMemberId: row.venue_member_id || acc.venueMemberId,
      },
      byAddress,
      byOwner,
    );
  }

  for (const [addr, userName] of buildPolymarketAddressUserIndex(profiles)) {
    if (!byAddress.has(addr))
      byAddress.set(addr, userName);
  }

  return { byAddress, byOwner };
}

export function resolveTradeUserName(trade: BuilderTradeUserLookup | null | undefined, index: BuilderTradeUserIndex): string | undefined {
  const ownerKey = String(trade?.owner ?? "").trim().toLowerCase();
  if (ownerKey && index.byOwner.has(ownerKey))
    return index.byOwner.get(ownerKey);
  const addr = normalizeEthAddress(trade?.maker);
  return addr ? (index.byAddress.get(addr) || "") : "";
}
