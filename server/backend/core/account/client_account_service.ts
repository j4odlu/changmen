import type { AccountServiceBody, AccountServiceResult } from "./account_service.js";
import type { PlayerOwnershipRow, OwnedPlayer } from "./player_ownership.js";
type AccountRow = Record<string, unknown>;
interface AccountSnapshot { existing: AccountRow[]; players: readonly PlayerOwnershipRow[] }
type AccountValidatorResult = { ok: true; players?: OwnedPlayer[] } | { ok: false; msg: string };
interface SportAccountPatch { accountId: number; clear: boolean; token: unknown; gateway: unknown; referer: unknown; venueMemberId: unknown; venueAccountName: unknown }
type SportParseResult = { ok: true; rows: SportAccountPatch[] } | { ok: false; msg: string };
type AccountTransaction = (userId: unknown, accounts: unknown[], prepare: (snapshot: AccountSnapshot) => Promise<AccountRow[]>) => Promise<unknown>;
type AccountMutation = (userId: unknown, ids: number[], transform: (snapshot: AccountSnapshot) => Promise<AccountRow[]>) => Promise<unknown>;

import { isVenueAccountKeyUniqueViolation, VenueAccountKeyConflictError } from "@changmen/db/venue_account_key.js";
import * as sb from "@changmen/db";
import { normalizeAccountMultiplyField, preserveStoredAccountMultiply } from "@changmen/shared/account_multiply";
import { canCreateLossRecord, isValidLossAmount, lossRecordRestrictionMessage } from "@changmen/shared/money_log_config";
import { saveObservationBatch } from "../admin_tools/order_observation.js";
import * as dbStore from "../db/store.js";
import store from "../esport-api/store.js";
import { emptyPage } from "../esport-api/stubs.js";
import {
  emptyDirectValue,
  isArrayKey,
  wrapObjectDirect,
} from "../esport-api/user_kv.js";
import * as accountStore from "./account_store.js";
import { preserveStoredAccountToken } from "./account_token_preserve.js";
import {
  isObSportBetToken,
  mergeSportObPatch,
  preserveSportObOnAccountSave,
  validateSportObMemberBinding,
} from "./ob_sport_account.js";
import * as orderStore from "./order_store.js";
import { listRayMonitorOrders } from "./ray_monitor_orders.js";
import { assertPlayerOwnedByUser, assertPlayersOwnedByUser, isPredictFunPlayerRow } from "./player_ownership.js";
import { enforcePolymarketPersistDto, stripPrivateKeysFromAccountList } from "./pm_token_strip.js";
import { resolvePresenceState } from "./user_presence.js";

async function handleCreateTagPlatform(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const platformName = body.platform || body.platformName || "";
  const playerName = body.playerName || "";
  const venueMemberId = String(body.venueMemberId || body.venueId || "").trim();
  const provider = String(body.provider || "").trim();
  if (!userId) {
    return { ok: false, msg: "请先登录" };
  }
  if (!platformName) {
    return { ok: false, msg: "platform 必填" };
  }
  if (venueMemberId) {
    if (!provider)
      return { ok: false, msg: "provider 与 venueMemberId 必填" };
  }
  else if (!playerName) {
    return { ok: false, msg: "platform 与 playerName 必填" };
  }
  try {
    const created = await accountStore.createTagPlatform(
      platformName,
      playerName,
      userId,
      { venueMemberId, provider },
    );
    // CreateTagPlatform 只写 players，主动回源，避免随后 GetData 命中缺行的内存缓存
    await dbStore.loadAccountsForUser(userId);
    return { ok: true, info: created };
  }
  catch (err) {
    return { ok: false, msg: (err as { message?: unknown }).message || "CreateTagPlatform 失败" };
  }
}

async function handleGetTagPlatforms(): Promise<AccountServiceResult> {
  return { ok: true, info: await accountStore.listTagPlatforms() };
}

/** PredictFun house：余额/订单仅服务端 Pf_* 写入；身份看 players，不看可改的 ACCOUNT.provider */
function isPredictFunClientSaveOrderRequest(body: AccountServiceBody | null | undefined, orders: unknown, player: PlayerOwnershipRow | null | undefined): boolean {
  const type = String(body?.type ?? body?.Type ?? "").trim().toLowerCase();
  if (type === "predictfun")
    return true;
  if (Array.isArray(orders) && orders.some((o) => {
    const p = String(o?.provider ?? o?.Type ?? "").trim().toLowerCase();
    return p === "predictfun";
  })) {
    return true;
  }
  return isPredictFunPlayerRow(player);
}

async function handleUpdateBalance(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const playerId = body.playerId;
  const balance = Number(body.balance);
  if (!playerId || (typeof body.balance !== "number" && typeof body.balance !== "string")
    || (typeof body.balance === "string" && !body.balance.trim()) || !Number.isFinite(balance)) {
    return { ok: false, msg: "playerId 与 balance 必填" };
  }
  if (userId) {
    const owned = await assertPlayerOwnedByUser(playerId, userId);
    if (!owned.ok)
      return owned;
    if (isPredictFunPlayerRow(owned.player)) {
      return {
        ok: false,
        msg: "PredictFun 余额仅由服务端买卖/结算更新，禁止 Client_UpdateBalance",
      };
    }
    const info = await accountStore.updatePlayerBalance(playerId, balance, userId);
    if (!info) {
      return { ok: false, msg: "更新余额失败" };
    }
    return { ok: true, info };
  }
  const player = await accountStore.getPlayer(playerId);
  if (!player) {
    return { ok: false, msg: "player 不存在" };
  }
  const info = await accountStore.updatePlayerBalance(playerId, balance, userId);
  if (!info) {
    return { ok: false, msg: "更新余额失败" };
  }
  return { ok: true, info };
}

async function handleDeletePlayer(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const playerId = body.playerId;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  const ok = await accountStore.deletePlayer(playerId, body.description || "正常删除", userId);
  if (ok) {
    if (userId)
      store.removeAccountForUser(userId, playerId);
    // 账号软删除不撤销历史资金记录；被黑、充值和提现仍参与历史报表。
  }
  return ok ? { ok: true, info: true } : { ok: false, msg: "player 不存在" };
}

async function handleGetMoneyLogs(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const playerId = body.playerId;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  const pageIndex = Number(body.pageIndex) || 1;
  const pageSize = Number(body.pageSize) || 20;
  return { ok: true, info: await accountStore.listMoneyLogs(playerId, pageIndex, pageSize, userId) };
}

async function handleGetMoneyLog(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const row = await accountStore.getMoneyLog(body.logId, userId);
  return { ok: true, info: row };
}

async function handleSaveMoneyLog(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  if (!userId)
    return { ok: false, msg: "请先登录" };
  const playerId = body.playerId ?? body.PlayerID;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  const type = body.type ?? body.Type ?? "Recharge";
  if (type !== "Recharge" && type !== "Withdraw" && type !== "Lose")
    return { ok: false, msg: "资金记录类型无效" };
  const logId = Number(body.logId ?? body.ID) || 0;
  let existingLoss = false;
  if (logId) {
    const existing = await accountStore.getMoneyLog(logId, userId);
    if (!existing || Number(existing.PlayerID) !== Number(playerId))
      return { ok: false, msg: "资金记录不存在或不属于该账号" };
    existingLoss = existing.Type === "Lose";
    if (existingLoss !== (type === "Lose"))
      return { ok: false, msg: "被黑记录与充提记录不能互相转换" };
  }
  // Existing losses remain editable; only new losses use the provider allowlist.
  if (type === "Lose" && !existingLoss
    && !canCreateLossRecord(owned.player?.provider))
    return { ok: false, msg: lossRecordRestrictionMessage };
  if (type === "Lose" && !isValidLossAmount(body.money ?? body.Money))
    return { ok: false, msg: "被黑金额必须是大于 0 的有效数字" };
  const deleteAccount = body.deleteAccountAfterSave === true || body.deleteAccountAfterSave === "true";
  if (deleteAccount && (type !== "Lose" || logId))
    return { ok: false, msg: "仅新增被黑记录可自动删除账号" };
  try {
    const row = await accountStore.saveMoneyLog(body, userId);
    if (!row)
      return { ok: false, msg: "保存失败" };
    if (row.accountDeleted === true)
      store.removeAccountForUser(userId, playerId);
    return { ok: true, info: row };
  }
  catch (error) {
    return { ok: false, msg: error instanceof Error ? error.message : "保存失败" };
  }
}

async function handleDeleteMoneyLog(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const ok = await accountStore.deleteMoneyLog(body.logId, userId);
  return ok ? { ok: true, info: true } : { ok: false, msg: "log 不存在" };
}

async function handleGetPlayerOrder(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const playerId = body.playerId;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  // 跨日平仓恢复只读取本账号指定的 PM 买单，不展开历史订单或资金流水。
  if (body.pmSellParentIds !== undefined) {
    let ids = body.pmSellParentIds;
    // Web 端以表单发送，数组编码为 JSON 字符串。
    if (typeof ids === "string") {
      try { ids = JSON.parse(ids); }
      catch { return { ok: false, msg: "PM 平仓原买单查询参数无效" }; }
    }
    if (owned.player?.provider !== "Polymarket" || !Array.isArray(ids) || !ids.length || ids.length > 1000
      || ids.some(id => typeof id !== "string" || !/^0x[0-9a-f]{64}$/i.test(id)))
      return { ok: false, msg: "PM 平仓原买单查询参数无效" };
    const wanted = new Set(ids.map(id => id.toLowerCase()));
    const accountId = owned.player.id;
    try {
      const rows: AccountRow[] = await sb.fetchOrdersByPlayerOrderIdsStrict(accountId, userId, [...wanted]);
      const orders = rows.filter(row => row.provider === "Polymarket" && Number(row.player_id) === accountId && row.user_id === userId
        && wanted.has(String(row.order_id).toLowerCase())).map(orderStore.toClientOrder)
        .filter(order => order.PmSide !== "sell");
      return { ok: true, info: { logs: [], orders } };
    }
    catch {
      return { ok: false, msg: "PM 平仓原买单读取失败" };
    }
  }
  // [changmen 扩展] 独立 RAY 原单恢复，不取流水或侧栏日期，不改变旧请求语义。
  if (body.rayMonitorOnly === true) {
    try {
      const orders = await listRayMonitorOrders(playerId, userId, body.orderIds ?? []);
      return { ok: true, info: { logs: [], orders } };
    }
    catch (error) {
      return { ok: false, msg: error instanceof Error ? error.message : "RAY 监控恢复失败" };
    }
  }
  // [changmen 扩展] includeLogs=false：PM getOrders 合并不需要流水，避免每次拉 1 万条
  const includeLogs = body?.includeLogs !== false && body?.includeLogs !== 0 && body?.includeLogs !== "0";
  let logs: AccountRow[] = [];
  if (includeLogs) {
    const page = await accountStore.listMoneyLogs(playerId, 1, 10000, userId);
    logs = (page.data || []).map(row => ({
      ID: row.logId,
      Type: row.type,
      Money: Number(row.money) || 0,
      Currency: row.currency || "CNY",
      Description: row.description || "",
      IsAuto: /\d+sec|\d+s$/i.test(row.description as string || "") ? 1 : 0,
      CreateAt: row.createAt || 0,
    }));
  }
  // [changmen 扩展] sinceCreateAt：窗口内 + 未结；省略则全量（MoneyRiskView）
  const sinceCreateAt = Number(body?.sinceCreateAt);
  const listOpts = Number.isFinite(sinceCreateAt) && sinceCreateAt > 0
    ? { sinceCreateAt }
    : undefined;
  const orders = (await orderStore.listByPlayer(playerId, userId, listOpts)).map(orderStore.scrubClientOrder);
  return { ok: true, info: { logs, orders } };
}

async function handleSaveOrder(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const playerId = body.playerId;
  if (!playerId)
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  let orders = [];
  try {
    orders = JSON.parse(body.orders as string || "[]");
  }
  catch {
    return { ok: false, msg: "orders JSON 无效" };
  }
  // PF：用户只提交下单意图（金额/价格），订单真相只经 Pf_* 服务端写入
  if (isPredictFunClientSaveOrderRequest(body, orders, owned.player)) {
    return {
      ok: false,
      msg: "PredictFun 订单禁止 Client_SaveOrder，请仅通过 Pf_SubmitOrder / Pf_GetOrders 等服务端路径更新",
    };
  }
  const saved = await orderStore.saveOrder(
    playerId,
    orders,
    userId,
    body.type || body.Type || "",
    body.rayMonitorOnly === true ? { rayMonitorOnly: true } : undefined,
  );
  if (!saved)
    return { ok: false, msg: "保存订单失败" };
  return { ok: true, info: true };
}

function handleGetUsers(): AccountServiceResult {
  const info = (dbStore.listProfileRows() as (AccountRow & { preferences?: unknown })[]).map((p) => {
    const id = String(p.id);
    const presence = resolvePresenceState(id, p);
    return {
      userId: id,
      userName: p.user_name || "",
      isOnline: presence.isOnline,
    };
  });
  return { ok: true, info };
}

/** A8 Io.loadAccounts：ACCOUNT 返回时归一化 PB / Polymarket 乘网默认 */
function enrichAccountRowFromPlayer(row: unknown) {
  return normalizeAccountMultiplyField(row);
}

/** [A8 可证实] accountId = CreateTagPlatform 返回的 playerId，禁止客户端自增 */
async function validateAccountRows(accounts: unknown, userId: unknown, snapshotRows: readonly PlayerOwnershipRow[]): Promise<AccountValidatorResult> {
  if (!Array.isArray(accounts))
    return { ok: false, msg: "ACCOUNT 必须是数组" };
  const seen = new Set();
  const ids = [];
  for (const row of accounts) {
    const id = Number(row?.accountId ?? row?.AccountId);
    if (!id) {
      return { ok: false, msg: "accountId 无效，请先调用 Client_CreateTagPlatform" };
    }
    if (seen.has(id))
      return { ok: false, msg: `accountId ${id} 重复` };
    seen.add(id);
    ids.push(id);
  }
  if (!ids.length)
    return { ok: true };
  return assertPlayersOwnedByUser(ids, userId, snapshotRows);
}

class AccountSaveRejected extends Error {
  declare result: AccountServiceResult;
  constructor(result: AccountServiceResult) {
    super(result.msg as string);
    this.result = result;
  }
}

async function prepareAccountSave(accounts: unknown, userId: unknown, { existing, players }: AccountSnapshot): Promise<AccountRow[]> {
  if (Array.isArray(accounts) && accounts.length === 0 && existing.length > 0) {
    throw new AccountSaveRejected({ ok: false, msg: "禁止用空列表覆盖已有账号，请刷新页面后重试" });
  }
  const checked = await validateAccountRows(accounts, userId, players);
  if (!checked.ok)
    throw new AccountSaveRejected(checked);
  const existingById = new Map(
    existing.map(a => [Number(a.accountId ?? a.AccountId), a]),
  );
  // players 平台身份（含 provider）不可由客户端 ACCOUNT 覆盖
  const playerById = new Map(
    (checked.players || []).map(p => [Number(p.id), p]),
  );
  const normalized = (accounts as AccountRow[]).map((row) => {
    const id = Number(row?.accountId ?? row?.AccountId);
    const enriched = enrichAccountRowFromPlayer(row);
    const prev = existingById.get(id);
    const player = playerById.get(id);
    const locked = preserveStoredAccountToken(
      preserveStoredAccountMultiply(enriched, prev),
      prev,
    );
    // 禁止客户端改掉服务端绑定的场馆身份（尤其 PredictFun）
    if (player?.provider)
      locked.provider = player.provider;
    else if (prev?.provider)
      locked.provider = prev.provider;
    const withSport = preserveSportObOnAccountSave(locked, prev);
    const storedBalanceTime = prev?.balanceUpdatedAt;
    const hasStoredBalanceTime = typeof storedBalanceTime === "number" && Number.isFinite(storedBalanceTime) && storedBalanceTime > 0;
    if (!isPredictFunPlayerRow(player || prev)) {
      // 普通账号的余额与成功时间保持同一份服务端快照；兼容未携带新字段的旧客户端。
      if (hasStoredBalanceTime) withSport.balanceUpdatedAt = storedBalanceTime;
      else delete withSport.balanceUpdatedAt;
    }
    else if (hasStoredBalanceTime && withSport.balanceUpdatedAt == null) {
      withSport.balanceUpdatedAt = storedBalanceTime;
    }
    // [changmen 扩展] ACCOUNT config saves cannot replace a newer Client_UpdateBalance result.
    if (player && !isPredictFunPlayerRow(player)) {
      withSport.balance = Number(player.totalBalance) || 0;
      if (Object.hasOwn(withSport, "totalBalance")) withSport.totalBalance = withSport.balance;
      if (Object.hasOwn(withSport, "Balance")) withSport.Balance = withSport.balance;
      if (Object.hasOwn(withSport, "TotalBalance")) withSport.TotalBalance = withSport.balance;
    }
    if (isPredictFunPlayerRow(player || prev || withSport)) {
      withSport.provider = "PredictFun";
      // PF 余额真相在 players.total_balance（debit/credit/充值）；
      // 客户端 SaveData 常省略 balance（PlatformAccount 构造后为 undefined），
      // Number(undefined)||0 会把账本绝对 SET 成 0。
      // 历史误写在 credit：与 resolvePfBalance / RDS CASE 对齐，迁入后再清 credit。
      const tb = Number(player?.totalBalance);
      const cr = Number(player?.credit);
      const keep = Number.isFinite(tb) && tb === 0 && Number.isFinite(cr) && cr > 0
        ? cr
        : tb;
      withSport.balance = Number.isFinite(keep) ? keep : 0;
      withSport.totalBalance = withSport.balance;
      withSport.credit = 0;
    }
    return withSport;
  });
  const dto = enforcePolymarketPersistDto(normalized);
  if (!dto.ok)
    throw new AccountSaveRejected(dto);
  return normalized;
}

async function handleSaveAccounts(accounts: unknown, userId: unknown): Promise<AccountServiceResult> {
  try {
    await (dbStore.saveAccountsTransactionForUser as AccountTransaction)(userId, Array.isArray(accounts) ? accounts : [],
      snapshot => prepareAccountSave(accounts, userId, snapshot));
  }
  catch (err) {
    if (err instanceof AccountSaveRejected)
      return err.result;
    if (err instanceof VenueAccountKeyConflictError || isVenueAccountKeyUniqueViolation(err))
      return { ok: false, msg: (err as { message?: unknown }).message || "该场馆操盘账号已被其他用户使用" };
    throw err;
  }
  return { ok: true, info: true };
}

function parseSaveSportAccountRows(body: unknown): SportParseResult {
  const raw: AccountRow = body && typeof body === "object" ? body as AccountRow : {};
  let list = raw.accounts;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    }
    catch {
      list = [];
    }
  }
  if (!Array.isArray(list))
    list = [raw];
  const rows: SportAccountPatch[] = [];
  for (const item of list as AccountRow[]) {
    if (!item || typeof item !== "object")
      continue;
    const accountId = Number(item.accountId ?? item.AccountId);
    if (!accountId)
      continue;
    rows.push({
      accountId,
      clear: item.clear === true || item.token === "",
      token: item.token,
      gateway: item.gateway,
      referer: item.referer,
      venueMemberId: item.venueMemberId ?? item.uid ?? item.sessionId,
      venueAccountName: item.venueAccountName ?? item.userName,
    });
  }
  if (!rows.length)
    return { ok: false, msg: "accountId 必填" };
  return { ok: true, rows };
}

/** [changmen 扩展] 只写 OB 体育凭证；不改电竞 token / 不 prune */
async function handleSaveSportAccount(body: unknown, userId: unknown): Promise<AccountServiceResult> {
  if (!userId)
    return { ok: false, msg: "请先登录" };
  const parsed = parseSaveSportAccountRows(body);
  if (!parsed.ok)
    return parsed;
  const ids = parsed.rows.map(row => row.accountId);
  try {
    await (dbStore.mutateAccountsForUser as AccountMutation)(userId, ids, async ({ existing, players }) => {
      const owned = await assertPlayersOwnedByUser(ids, userId, players);
      if (!owned.ok) throw new AccountSaveRejected(owned);
      const list = existing.map(row => ({ ...row }));
      const byId = new Map(list.map(row => [Number(row?.accountId ?? row?.AccountId), row]));
      for (const patch of parsed.rows) {
        const current = byId.get(patch.accountId);
        if (!current)
          throw new AccountSaveRejected({ ok: false, msg: `账号 ${patch.accountId} 不存在` });
        if (String(current.provider || "").trim().toUpperCase() !== "OB")
          throw new AccountSaveRejected({ ok: false, msg: "仅 OB 账号可保存体育 token" });
        if (patch.clear) {
          delete current.sportOb;
          continue;
        }
        const token = String(patch.token || "").trim();
        const gateway = String(patch.gateway || "").trim();
        const venueMemberId = String(patch.venueMemberId || "").trim();
        const venueAccountName = String(patch.venueAccountName || "").trim();
        if (!isObSportBetToken(token))
          throw new AccountSaveRejected({ ok: false, msg: "体育 token 格式无效" });
        if (!/^\d{18,}$/.test(venueMemberId))
          throw new AccountSaveRejected({ ok: false, msg: "体育账号 UID 无效" });
        const bindingError = validateSportObMemberBinding(current, { venueAccountName });
        if (bindingError)
          throw new AccountSaveRejected({ ok: false, msg: bindingError });
        try {
          const url = new URL(gateway);
          if (!/^https?:$/.test(url.protocol))
            throw new AccountSaveRejected({ ok: false, msg: "体育网关无效" });
        }
        catch {
          throw new AccountSaveRejected({ ok: false, msg: "体育网关无效" });
        }
        const merged = mergeSportObPatch(current.sportOb, patch);
        if (merged)
          current.sportOb = merged;
        else
          delete current.sportOb;
      }
      return list;
    });
  }
  catch (err) {
    if (err instanceof AccountSaveRejected) return err.result;
    if (err instanceof VenueAccountKeyConflictError || isVenueAccountKeyUniqueViolation(err))
      return { ok: false, msg: (err as { message?: unknown }).message || "该场馆操盘账号已被其他用户使用" };
    throw err;
  }
  return { ok: true, info: true };
}

async function handleSaveData(key: unknown, content: unknown, userId: unknown): Promise<AccountServiceResult> {
  if (key === "ACCOUNT") {
    let accounts = [];
    try {
      accounts = content ? JSON.parse(content as string) : [];
    }
    catch {
      return { ok: false, msg: "ACCOUNT JSON 无效" };
    }
    return handleSaveAccounts(accounts, userId);
  }
  if (store.isUserSettingKey(key)) {
    try {
      await store.setUserSetting(userId, key, content ?? "");
    }
    catch {
      return { ok: false, msg: "设置保存失败，请重试" };
    }
    return { ok: true, info: true };
  }
  return { ok: true, info: true };
}

function handleGetData(key: unknown, userId: unknown): AccountServiceResult {
  if (key === "ACCOUNT") {
    const accounts = store.getAccountsForUser(userId);
    const stripped = stripPrivateKeysFromAccountList(
      accounts.map(a => (a && typeof a === "object" ? { ...a } : a)),
    );
    return { ok: true, info: stripped, direct: stripped };
  }

  const isUserScoped = store.isUserSettingKey(key);
  const raw = isUserScoped ? store.getUserSetting(userId, key) : null;
  if (raw == null) {
    const empty = emptyDirectValue(key);
    if (empty !== null) {
      return { ok: true, info: empty, direct: empty };
    }
    return { ok: true, info: null, direct: null };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw as string);
  }
  catch {
    parsed = raw;
  }

  if (Array.isArray(parsed)) {
    const rows
      = key === "ACCOUNT" ? parsed.map(row => enrichAccountRowFromPlayer(row)) : parsed;
    return { ok: true, info: rows, direct: rows };
  }
  if (parsed && typeof parsed === "object") {
    const direct = isUserScoped ? parsed : wrapObjectDirect(parsed);
    return { ok: true, info: parsed, direct };
  }
  if (isArrayKey(key)) {
    return { ok: true, info: [], direct: [] };
  }
  return { ok: true, info: parsed, direct: parsed };
}

async function handleGetUserProfit(): Promise<AccountServiceResult> {
  const rows = await orderStore.listUserProfitRank();
  return { ok: true, info: rows };
}

async function handleGetOrderList(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  const date = body.date || orderStore.toDateKey(Date.now());
  const pageSize = Number(body.pageSize) || 1024;
  const pageIndex = Number(body.pageIndex) || 1;
  const { list, total } = await orderStore.listByDatePage(date, userId, pageIndex, pageSize);
  return {
    ok: true,
    info: { list, total, pageIndex, pageSize },
  };
}

async function handleSaveOrderBind(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  let orders = body.orders;
  if (typeof orders === "string") {
    try {
      orders = JSON.parse(orders);
    }
    catch {
      return { ok: false, msg: "orders JSON 无效" };
    }
  }
  if (!Array.isArray(orders))
    return { ok: false, msg: "orders 必须是数组" };
  const bound = await orderStore.saveOrderBind(orders, userId);
  if (!bound)
    return { ok: false, msg: "绑单失败（订单不存在或 link 更新失败）" };
  return { ok: true, info: true };
}

/** [changmen 扩展] 侧栏手动改绑：单笔订单 link 新→老 */
async function handleRebindOrderLink(body: AccountServiceBody | null | undefined, userId: unknown): Promise<AccountServiceResult> {
  const orderId = String(body?.orderId ?? body?.OrderID ?? "").trim();
  const toLinkId = Number(body?.toLinkId ?? body?.toLink ?? body?.LinkID);
  if (!orderId)
    return { ok: false, msg: "orderId 必填" };
  if (!Number.isFinite(toLinkId) || toLinkId === 0)
    return { ok: false, msg: "toLinkId 无效" };
  const result = await orderStore.rebindOrderLink(userId, orderId, toLinkId);
  if (!result?.ok)
    return { ok: false, msg: result?.msg || "改绑失败" };
  return {
    ok: true,
    info: {
      orderId: result.orderId,
      fromLinkId: result.fromLinkId,
      toLinkId: result.toLinkId,
    },
  };
}

async function handleSaveUserLog(body: AccountServiceBody, userId: unknown): Promise<AccountServiceResult> {
  if (!userId)
    return { ok: false, msg: "请先登录" };
  const observation = await saveObservationBatch(body, userId);
  if (observation)
    return observation;
  const title = String(body.title || "").trim();
  if (!title)
    return { ok: false, msg: "title 必填" };
  let data = "";
  if (body.data != null) {
    data = typeof body.data === "string" ? body.data : JSON.stringify(body.data);
  }
  else if (body.rows != null) {
    data = typeof body.rows === "string" ? body.rows : JSON.stringify(body.rows);
  }
  const ok = await accountStore.saveUserLog(userId, title, data);
  return ok ? { ok: true, info: true } : { ok: false, msg: "写入用户日志失败" };
}

export {
  emptyPage,
  handleCreateTagPlatform,
  handleDeleteMoneyLog,
  handleDeletePlayer,
  handleGetData,
  handleGetMoneyLog,
  handleGetMoneyLogs,
  handleGetOrderList,
  handleGetPlayerOrder,
  handleGetTagPlatforms,
  handleGetUserProfit,
  handleGetUsers,
  handleRebindOrderLink,
  handleSaveAccounts,
  handleSaveData,
  handleSaveMoneyLog,
  handleSaveOrder,
  handleSaveOrderBind,
  handleSaveSportAccount,
  handleSaveUserLog,
  handleUpdateBalance,
  isPredictFunClientSaveOrderRequest,
  isPredictFunPlayerRow,
};
