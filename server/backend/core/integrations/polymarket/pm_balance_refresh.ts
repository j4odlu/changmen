import type {PmDefaultsAccount} from './platform_account_defaults.ts';
export interface PmBalanceRefreshBody {playerId?: unknown}
export type PmBalanceRefreshResult = {ok: true; info: Record<string, unknown>} | {ok: false; msg: string};
import { normalizeAccountMultiplyField } from "@changmen/shared/account_multiply";
import * as accountStore from "../../account/account_store.js";
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import { enrichPmAccountFromPlatformDefaults } from "./account_defaults.js";
import store from "../../esport-api/store.js";
import { fetchPolymarketCollateralBalance } from "./balance.js";
import { resolveOwnedPmAccount, syncAccountRowInKv } from "./pm_account_context.ts";

export async function handleRefreshPmBalance(body: PmBalanceRefreshBody, userId?: unknown): Promise<PmBalanceRefreshResult> {
  const playerId = body.playerId;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  const accounts = userId ? store.getAccountsForUser(userId) : accountStore.getAccountsFromKv();
  const row = normalizeAccountMultiplyField(
    accounts.find(r => String(r.accountId) === String(playerId)),
  );
  if (!row)
    return { ok: false, msg: "account 不存在" };
  if (String(row.provider ?? "").trim().toLowerCase() !== "polymarket")
    return { ok: false, msg: "仅 Polymarket 账号可用 Pm_RefreshBalance" };
  const enriched = enrichPmAccountFromPlatformDefaults(row) as PmDefaultsAccount;
  if (!enriched.token)
    return { ok: false, msg: "PM 账号缺少 token" };
  try {
    const bal = await fetchPolymarketCollateralBalance(enriched);
    if (!bal)
      return { ok: true, info: { ...row, balance: undefined } };
    const balance = Number(bal.balance) || 0;
    const credit = Number(row.credit) || 0;
    await accountStore.updatePlayerBalance(playerId, balance, userId);
    const synced = await syncAccountRowInKv(playerId, {
      balance,
      currency: bal.currency || "USDT",
      totalProfit: balance - credit,
    }, userId);
    return synced ? { ok: true, info: synced } : { ok: false, msg: "PM 账号不存在" };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
