/**
 * [changmen 扩展] 订单栏 PM 卖出：对当前买单下 FOK，确认到终态后落库。
 * 平仓中（closing）为过渡态；出口只有已平仓 / 未成交可再卖。
 */
import { ElMessage } from "element-plus";
import { shallowRef } from "vue";
import type { PlatformAccount } from "@/models/platformAccount";
import type { VenueOrder } from "@changmen/venue-browser/adapter/contract";
import {
  awaitPolymarketManualSellFinalOutcome,
  hasOpenPolymarketPosition,
  resolvePmRemainingShares,
  sellPolymarketBuyPosition,
} from "@changmen/venue-browser/polymarket";
import { saveOrders, getPmSubmission } from "@/api/order";
import { getPmSellParents } from "@/api/chat";
import { validatePmSubmission } from "@changmen/shared/pm_submission";
import { groupOrdersByEffectiveLink } from "@/shared/orderLink";
import { formatPolymarketApiDecimal } from "@/shared/pmOrderDisplay";
import { useAccountStore } from "@/stores/accountStore";
import { useOrderStore } from "@/stores/orderStore";
import type { OrderRow } from "@/types/order";
import { finishPmSubmitAttempt, pmAccountSubmitAttempts, pmSubmitScope, pmSubmitMaker } from "@changmen/venue-browser/polymarket";
import { getAuthSessionVersion, isAuthSessionCurrent } from "@/api/client";
import { isArbAutoSellInFlight } from "@/extensions/arbBet/arbAutoSellLock";

type ClosingEntry = {
  sellRecovery?: "trades";
  pmScope?: string;
  accountId?: number;
  ordersToSave?: VenueOrder[];
  sellOrderId: string;
  at: number;
  fallbackPrice?: number;
  sharesWanted?: number;
};

/** 飞行中 / 确认框中：响应式，供按钮 disabled */
const sellingOrderIds = shallowRef(new Set<string>());
/** 平仓确认中：买单 → 卖单号（session 内跨刷新保留） */
const CLOSING_KEY = "pmManualSell.closing";
const PM_ORDER_HASH = /^0x[0-9a-f]{64}$/i;
function buyKey(value: unknown): string {
  const id = String(value ?? "").trim();
  return PM_ORDER_HASH.test(id) ? id.toLowerCase() : id;
}
const closingByBuyId = shallowRef(loadClosing());
/** resume 防重入 */
let resumeInFlight = false;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleResumePmManualSellClosings(delayMs = 5_000): void {
  if (resumeTimer)
    return;
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    // 多笔卖单串行核对时，下一轮定时器可能先于本轮结束。
    if (resumeInFlight) return scheduleResumePmManualSellClosings();
    void resumePmManualSellClosings();
  }, delayMs);
}

function loadClosing(): Map<string, ClosingEntry> {
  const map = new Map<string, ClosingEntry>();
  try {
    const raw = sessionStorage.getItem(CLOSING_KEY);
    if (raw) {
      const obj = JSON.parse(raw) as Record<string, ClosingEntry | string>;
      for (const [buyId, v] of Object.entries(obj)) {
        const id = buyKey(buyId);
        if (!id)
          continue;
        if (typeof v === "string") {
          const sellId = v.trim();
          if (sellId)
            map.set(id, { sellOrderId: sellId, at: Date.now() });
          continue;
        }
        const sellId = String(v?.sellOrderId ?? "").trim();
        if (sellId) {
          map.set(id, {
            sellRecovery: v.sellRecovery === "trades" ? "trades" : undefined,
            sellOrderId: sellId,
            at: Number(v?.at) || Date.now(),
            fallbackPrice: Number(v?.fallbackPrice) > 0 ? Number(v.fallbackPrice) : undefined,
            sharesWanted: Number(v?.sharesWanted) > 0 ? Number(v.sharesWanted) : undefined,
            pmScope: typeof v.pmScope === "string" ? v.pmScope : undefined,
            accountId: Number(v.accountId) || undefined,
            ordersToSave: Array.isArray(v.ordersToSave) ? v.ordersToSave : undefined,
          });
        }
      }
    }
  }
  catch { /* ignore */ }

  return map;
}

function writeClosing(map: Map<string, ClosingEntry>): void {
  try {
    const obj: Record<string, ClosingEntry> = {};
    for (const [k, v] of map)
      obj[k] = v;
    sessionStorage.setItem(CLOSING_KEY, JSON.stringify(obj));
  }
  catch { /* ignore quota */ }
}

function setClosingMap(next: Map<string, ClosingEntry>): void {
  closingByBuyId.value = next;
  writeClosing(next);
}

function enterClosing(
  buyOrderId: string,
  sellOrderId: string,
  opts?: { fallbackPrice?: number; sharesWanted?: number; account?: PlatformAccount },
): void {
  const id = buyKey(buyOrderId);
  const sellId = String(sellOrderId ?? "").trim();
  if (!id)
    return;
  const next = new Map(closingByBuyId.value);
  next.set(id, {
    sellRecovery: "trades",
    ...(opts?.account ? { pmScope: pmSubmitScope(opts.account), accountId: opts.account.accountId } : {}),
    sellOrderId: sellId,
    at: Date.now(),
    fallbackPrice: opts?.fallbackPrice,
    sharesWanted: opts?.sharesWanted,
  });
  setClosingMap(next);
}

function clearClosing(buyOrderId: string): void {
  const id = buyKey(buyOrderId);
  const entry = closingByBuyId.value.get(id);
  if (!id || entry?.sellRecovery !== "trades")
    return;
  const sellId = entry.sellOrderId;
  const scope = entry.pmScope;
  if (sellId) {
    for (const account of useAccountStore().accounts ?? []) {
      if (account.provider !== "Polymarket") continue;
      try { if (!scope || pmSubmitScope(account) === scope) finishPmSubmitAttempt(account, sellId); } catch { /* 保留持久化锁 */ }
    }
  }
  const next = new Map(closingByBuyId.value);
  next.delete(id);
  setClosingMap(next);
}

function setHas(refSet: typeof sellingOrderIds, id: string): boolean {
  return refSet.value.has(id);
}

function addId(refSet: typeof sellingOrderIds, id: string): void {
  if (refSet.value.has(id))
    return;
  const next = new Set(refSet.value);
  next.add(id);
  refSet.value = next;
}

function removeId(refSet: typeof sellingOrderIds, id: string): void {
  if (!refSet.value.has(id))
    return;
  const next = new Set(refSet.value);
  next.delete(id);
  refSet.value = next;
}

function venueOrdersToLocalRows(buyRow: OrderRow, orders: VenueOrder[]): OrderRow[] {
  const playerId = Number(buyRow.PlayerID) || 0;
  const link = Number(buyRow.Link) || Number(orders.find(o => o.link)?.link) || 0;
  return orders.map((vo) => {
    if (vo.pmSide === "sell") {
      return {
        OrderID: vo.orderId,
        Link: vo.link ?? link,
        Type: "Polymarket",
        Match: vo.match,
        Bet: vo.bet,
        Item: vo.item,
        Odds: vo.odds,
        BetMoney: vo.betMoney,
        Money: vo.money,
        Status: "None",
        CreateAt: vo.createAt,
        PlayerID: playerId,
        PmTokenId: vo.pmTokenId,
        PmShares: vo.pmShares,
        PmFillPrice: vo.pmFillPrice,
        PmStakeUsdc: vo.pmStakeUsdc,
        PmConditionId: vo.pmConditionId,
        PmOrigin: vo.pmOrigin,
        PmRealizedPnlUsdc: vo.pmRealizedPnlUsdc,
        PmSide: "sell",
        PmBuyOrderId: vo.pmBuyOrderId ?? String(buyRow.OrderID ?? ""),
      } satisfies OrderRow;
    }
    return {
      ...buyRow,
      Money: vo.money,
      PmStakeUsdc: vo.pmStakeUsdc,
      PmAttributedSellShares: vo.pmAttributedSellShares,
      PmSellState: vo.pmSellState,
      PmRealizedPnlUsdc: vo.pmRealizedPnlUsdc,
      PmSellProceeds: vo.pmSellProceeds,
      PmLastSellOrderId: vo.pmLastSellOrderId,
      PmSide: "buy",
      PmOrigin: vo.pmOrigin ?? buyRow.PmOrigin,
      PositionEvents: mergePositionEventsLocal(buyRow.PositionEvents, vo.positionEvents),
    } satisfies OrderRow;
  });
}

type PositionSellEvent = NonNullable<NonNullable<OrderRow["PositionEvents"]>["sells"]>[number];

function mergePositionEventsLocal(
  prev: OrderRow["PositionEvents"] | undefined,
  incoming: VenueOrder["positionEvents"] | undefined,
): OrderRow["PositionEvents"] | undefined {
  const byId = new Map<string, PositionSellEvent>();
  for (const e of prev?.sells ?? []) {
    const id = String(e?.id ?? "").trim();
    if (!id)
      continue;
    byId.set(id.toLowerCase(), { ...e, id });
  }
  for (const e of incoming?.sells ?? []) {
    const id = String(e?.id ?? "").trim();
    if (!id)
      continue;
    const key = id.toLowerCase();
    byId.set(key, { ...byId.get(key), ...e, id });
  }
  if (!byId.size)
    return prev;
  return {
    sells: [...byId.values()].sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0)),
  };
}

/** 落库失败时先改本地，避免按钮仍可卖 */
function applyManualSellOrdersLocally(buyRow: OrderRow, ordersToSave: VenueOrder[]): void {
  const orderStore = useOrderStore();
  const byId = new Map<string, OrderRow>();
  for (const rows of orderStore.orders.values()) {
    for (const row of rows)
      byId.set(buyKey(row.OrderID), row);
  }
  // 后台恢复历史交易时，不把旧日期的订单插进当前侧栏。
  if (byId.get(buyKey(buyRow.OrderID))?.PlayerID !== buyRow.PlayerID) return;
  for (const local of venueOrdersToLocalRows(buyRow, ordersToSave)) {
    const id = buyKey(local.OrderID);
    if (!id)
      continue;
    byId.set(id, local);
  }
  orderStore.orders = groupOrdersByEffectiveLink([...byId.values()]);
}

/** 核对及保存可能跨越用户、钱包或平仓记录变更，不能仅检查原账号对象。 */
function sellContextGuard(account: PlatformAccount, buyId: string) {
  const session = getAuthSessionVersion();
  const scope = pmSubmitScope(account);
  const entry = closingByBuyId.value.get(buyId);
  return () => {
    if (!isAuthSessionCurrent(session) || closingByBuyId.value.get(buyId) !== entry)
      return false;
    const active = useAccountStore().findAccount(account.accountId);
    if (!active?.token || active.provider !== "Polymarket" || active.accountId !== account.accountId)
      return false;
    try { return pmSubmitScope(account) === scope && (active === account || pmSubmitScope(active) === scope); }
    catch { return false; }
  };
}

async function persistFilledSell(
  account: PlatformAccount,
  buyRow: OrderRow,
  ordersToSave: VenueOrder[],
): Promise<boolean> {
  // [changmen 扩展] 只有带持久 GTC 身份的原单使用专用保存；普通卖出保留原函数体。
  if (buyRow.PmGtcExecutionId)
    return persistGtcFilledSell(account, buyRow, ordersToSave);
  const sessionVersion = getAuthSessionVersion();
  const scope = pmSubmitScope(account);
  const current = () => isAuthSessionCurrent(sessionVersion) && scope === pmSubmitScope(account);
  try {
    await saveOrders(account, ordersToSave);
    return current();
  }
  catch (saveErr) {
    if (!current()) return false;
    try {
      await saveOrders(account, ordersToSave);
      return current();
    }
    catch {
      if (!current()) return false;
      const id = String(buyRow.OrderID ?? "");
      const closing = closingByBuyId.value.get(id);
      if (closing) {
        const next = new Map(closingByBuyId.value);
        next.set(id, { ...closing, ordersToSave });
        setClosingMap(next);
      }
      // 勿立刻 fetchOrders：会冲掉本地乐观已平仓，导致按钮可再卖 → 双卖
      applyManualSellOrdersLocally(buyRow, ordersToSave);
      scheduleResumePmManualSellClosings();
      ElMessage.error(
        `链上已平仓，但订单落库失败：${saveErr instanceof Error ? saveErr.message : String(saveErr)}。已按已平仓展示，请稍后刷新。`,
      );
      return false;
    }
  }
}

async function persistGtcFilledSell(
  account: PlatformAccount,
  buyRow: OrderRow,
  ordersToSave: VenueOrder[],
): Promise<boolean> {
  const sessionVersion = getAuthSessionVersion();
  const scope = pmSubmitScope(account);
  const current = () => isAuthSessionCurrent(sessionVersion) && scope === pmSubmitScope(account);
  const persist = async () => {
    if (buyRow.PmGtcExecutionId) {
      // [changmen 扩展] 仅这张 GTC 原单的平仓核对净回款，FOK 保留原保存路径。
      const { saveOrders: saveGtcOrders } = await import("@/orderModes/gtc/ordersApi");
      await saveGtcOrders(account, ordersToSave.map(row => ({ ...row, pmGtcExecutionId: buyRow.PmGtcExecutionId })));
    }
    else {
      await saveOrders(account, ordersToSave);
    }
  };
  try {
    await persist();
    return current();
  }
  catch (saveErr) {
    if (!current()) return false;
    try {
      await persist();
      return current();
    }
    catch {
      if (!current()) return false;
      const id = String(buyRow.OrderID ?? "");
      const closing = closingByBuyId.value.get(id);
      if (closing) {
        const next = new Map(closingByBuyId.value);
        next.set(id, { ...closing, ordersToSave });
        setClosingMap(next);
      }
      // 勿立刻 fetchOrders：会冲掉本地乐观已平仓，导致按钮可再卖 → 双卖
      applyManualSellOrdersLocally(buyRow, ordersToSave);
      scheduleResumePmManualSellClosings();
      const reason = saveErr instanceof Error ? saveErr.message : String(saveErr);
      if (buyRow.PmGtcExecutionId) {
        // GTC 保存包含 CONFIRMED 成交及净回款核对；撮合回执不能证明链上结算已完成。
        ElMessage.warning(`卖单已返回成交，成交确认、净回款核对或订单保存尚未完成：${reason}。已保留原卖单并自动重试，请勿重复卖出。`);
      }
      else {
        ElMessage.error(`链上已平仓，但订单落库失败：${reason}。已按已平仓展示，请稍后刷新。`);
      }
      return false;
    }
  }
}

/** 仅向对应账号、钱包的父买单展示本次卖单号（提交结果未知时是原单哈希）。 */
export function pendingPmSellId(row: OrderRow): string {
  const entry = closingByBuyId.value.get(buyKey(row.OrderID));
  if (!entry?.pmScope || entry.accountId !== Number(row.PlayerID)) return "";
  const account = useAccountStore().findAccount(entry.accountId);
  if (!account?.token || account.provider !== "Polymarket") return "";
  try { return entry.pmScope === pmSubmitScope(account) ? entry.sellOrderId : ""; }
  catch { return ""; }
}

export function isPmManualSellClosing(orderId: string | number | undefined): boolean {
  return closingByBuyId.value.has(buyKey(orderId));
}

/** 供自动卖（arb）写入平仓中会话，落库失败时可 resume */
export function trackPmManualSellClosing(
  buyOrderId: string,
  info: { sellOrderId: string; fallbackPrice?: number; sharesWanted?: number },
  account?: PlatformAccount,
): void {
  enterClosing(buyOrderId, info.sellOrderId, {
    fallbackPrice: info.fallbackPrice,
    sharesWanted: info.sharesWanted,
    account,
  });
  // 自动卖出可能早于 PM 钱包流水返回，无需等待下一次手动刷新。
  scheduleResumePmManualSellClosings();
}

export function clearPmManualSellClosing(buyOrderId: string): void {
  clearClosing(buyOrderId);
}

export function canManualSellPmBuy(row: OrderRow): boolean {
  const orderId = String(row.OrderID ?? "").trim();
  if (!orderId)
    return false;
  if (isPmManualSellClosing(orderId) || isArbAutoSellInFlight(orderId))
    return false;
  if (String(row.Type ?? "").trim() !== "Polymarket")
    return false;
  if (row.PmSide === "sell")
    return false;
  if (!String(row.PmTokenId ?? "").trim())
    return false;
  if (resolvePmRemainingShares(row) <= 0.0001)
    return false;
  return hasOpenPolymarketPosition(row);
}

export function isPmManualSellInFlight(orderId: string | number | undefined): boolean {
  const id = buyKey(orderId);
  return setHas(sellingOrderIds, id) || isArbAutoSellInFlight(id) || isPmManualSellClosing(id);
}

async function applyFinalFilled(
  buyRow: OrderRow,
  account: PlatformAccount,
  ordersToSave: VenueOrder[],
  sharesSold: number,
  sharesWanted: number,
  partialFill: boolean,
): Promise<void> {
  const orderId = buyKey(buyRow.OrderID);
  const current = sellContextGuard(account, orderId);
  // 保存失败时按同一个父单键保留补丁，场馆返回的原始保存内容不变。
  const parent = orderId === buyRow.OrderID ? buyRow : { ...buyRow, OrderID: orderId };
  const saved = await persistFilledSell(account, parent, ordersToSave);
  if (!saved || !current()) {
    // 落库失败：已 toast error + 本地乐观已平仓 + 保留 closing；勿再报成功
    return;
  }
  clearClosing(orderId);
  try {
    await useOrderStore().fetchOrders();
  }
  catch { /* ignore */ }
  const sharesText = formatPolymarketApiDecimal(sharesWanted);
  if (partialFill) {
    ElMessage.warning(
      `仅成交 ${formatPolymarketApiDecimal(sharesSold)} / ${sharesText} 份（已平仓写入）`,
    );
  }
  else {
    ElMessage.success(`已平仓 ${formatPolymarketApiDecimal(sharesSold)} 份`);
  }
}

/** 跨日或保存回执丢失时按账号查原买单，避免把本地乐观展示当作服务器已归账。 */
async function loadSellParents(entries: [string, ClosingEntry][], visible: Map<string, OrderRow>) {
  const store = useAccountStore();
  const session = getAuthSessionVersion();
  const parents = new Map(visible);
  for (const account of store.accounts ?? []) {
    if (!account.token || account.provider !== "Polymarket") continue;
    const missing = entries.filter(([id, entry]) => entry.accountId === account.accountId && entry.pmScope
      && (!visible.has(id) || entry.ordersToSave?.length)
      && !setHas(sellingOrderIds, id) && PM_ORDER_HASH.test(id));
    if (!missing.length) continue;
    try {
      const scope = pmSubmitScope(account);
      const ids = missing.filter(([, entry]) => entry.pmScope === scope).map(([id]) => id);
      for (const id of ids) parents.delete(id);
      for (let start = 0; start < ids.length; start += 1000) {
        if (!isAuthSessionCurrent(session)) return parents;
        const requested = new Set(ids.slice(start, start + 1000));
        const orders = await getPmSellParents(account.accountId, [...requested]);
        const current = store.findAccount(account.accountId);
        if (!isAuthSessionCurrent(session) || !current || pmSubmitScope(current) !== scope) return parents;
        for (const row of orders) {
          const id = buyKey(row.OrderID);
          if (requested.has(id) && row.PlayerID === account.accountId && row.Type === "Polymarket"
            && row.PmSide !== "sell" && row.PmTokenId && !row.DisplayOnly)
            parents.set(id, row);
        }
      }
    }
    catch {
      if (isAuthSessionCurrent(session)) scheduleResumePmManualSellClosings();
    }
  }
  return parents;
}

/** 只续查新版发起的卖出，按卖单提交时的标记判断，跨日不受影响。 */
export async function resumePmManualSellClosings(): Promise<void> {
  if (resumeInFlight)
    return;
  for (const account of useAccountStore().accounts ?? []) {
    if (account.provider !== "Polymarket") continue;
    try {
      for (const attempt of pmAccountSubmitAttempts(account)) {
        if (attempt.side !== "SELL" || attempt.sellRecovery !== "trades" || !attempt.parentBuyId) continue;
        // 日志早于提交回执写入。此时刷新列表不能替换前台流程正在跟踪的卖单。
        const buyId = buyKey(attempt.parentBuyId);
        if (setHas(sellingOrderIds, buyId) || isArbAutoSellInFlight(buyId)) continue;
        const previous = closingByBuyId.value.get(buyId);
        if (previous?.sellRecovery !== "trades")
          enterClosing(attempt.parentBuyId, attempt.acceptedOrderId || attempt.orderHash,
            { sharesWanted: Number(attempt.makerAmount) / 1e6,
              fallbackPrice: Number(attempt.takerAmount) / Number(attempt.makerAmount), account });
        else if (!previous.pmScope && (previous.sellOrderId === attempt.orderHash || previous.sellOrderId === attempt.acceptedOrderId)) {
          previous.pmScope = pmSubmitScope(account);
          previous.accountId = account.accountId;
          writeClosing(closingByBuyId.value);
        }
      }
    } catch { /* 凭证尚未可用时不解除锁 */ }
  }
  // 旧会话可能还有上次保存失败的订单内容，也不能重放到线上账本。
  const entries = [...closingByBuyId.value.entries()].filter(([id, entry]) => {
    if (entry.sellRecovery !== "trades") return false;
    if (!isArbAutoSellInFlight(id)) return true;
    scheduleResumePmManualSellClosings();
    return false;
  });
  if (!entries.length)
    return;

  resumeInFlight = true;
  const orderStore = useOrderStore();
  const accountStore = useAccountStore();
  try {
    const session = getAuthSessionVersion();
    const visible = new Map<string, OrderRow>();
    for (const rows of orderStore.orders.values()) {
      for (const row of rows)
        if (row.Type === "Polymarket" && row.PmSide !== "sell" && !row.DisplayOnly)
          visible.set(buyKey(row.OrderID), row);
    }
    const byId = await loadSellParents(entries, visible);

    for (const [buyId, entry] of entries) {
      if (!isAuthSessionCurrent(session)) return;
      // 正在卖出流程中：勿并发 resume
      if (setHas(sellingOrderIds, buyId) || closingByBuyId.value.get(buyId) !== entry)
        continue;
      if (isArbAutoSellInFlight(buyId)) {
        scheduleResumePmManualSellClosings();
        continue;
      }

      const row = byId.get(buyId);
      if (!row) {
        // 列表尚未加载或过滤掉父单，不能解除未决卖出。
        continue;
      }
      if (!entry.sellOrderId) {
        clearClosing(buyId);
        continue;
      }
      const account = accountStore.findAccount(Number(row.PlayerID));
      if (!account?.token || account.provider !== "Polymarket") continue;
      const current = sellContextGuard(account, buyId);
      if (!entry.pmScope) {
        const original = pmAccountSubmitAttempts(account).find(attempt => buyKey(attempt.parentBuyId) === buyId
          && (attempt.orderHash === entry.sellOrderId || attempt.acceptedOrderId === entry.sellOrderId));
        if (!original) {
          let snapshot;
          try { snapshot = validatePmSubmission(await getPmSubmission(account.accountId, buyId), buyId, account.accountId); }
          catch { continue; }
          if (!current() || !snapshot?.makerAddress || snapshot.makerAddress !== pmSubmitMaker(account)) continue;
        }
        entry.pmScope = pmSubmitScope(account);
        entry.accountId = account.accountId;
        writeClosing(closingByBuyId.value);
      }
      if (entry.pmScope !== pmSubmitScope(account) || entry.accountId !== account.accountId) continue;
      // 旧版会话可能只有本地展示，不能据此丢弃待保存的补丁。
      const optimistic = entry.ordersToSave?.length && visible.get(buyId) === row;
      if (!optimistic) {
        const accountedSell = String(row.PmLastSellOrderId ?? "").toLowerCase() === entry.sellOrderId.toLowerCase()
          || row.PositionEvents?.sells?.some(event => String(event.id).toLowerCase() === entry.sellOrderId.toLowerCase());
        if (accountedSell) {
          clearClosing(buyId);
          continue;
        }
        // 父单被其它卖出关闭不能证明本次卖单已归账，保留资产锁。
        if (String(row.PmSellState ?? "").toLowerCase() === "closed"
          || resolvePmRemainingShares(row) <= 0.0001) continue;
      }
      addId(sellingOrderIds, buyId);
      try {
        const final = entry.ordersToSave?.length
          ? { outcome: "filled" as const, ordersToSave: entry.ordersToSave }
          : await awaitPolymarketManualSellFinalOutcome({
            account,
            buyRow: row,
            sellOrderId: entry.sellOrderId,
            fallbackPrice: entry.fallbackPrice,
            sharesWanted: entry.sharesWanted,
          });
        if (!current()) continue;
        if (final.outcome === "filled") {
          // 后台恢复每轮仅写一次。超时要先核对服务端记录，不能用乐观展示判定已归账。
          const orders = final.ordersToSave;
          if (!entry.ordersToSave?.length) {
            entry.ordersToSave = orders;
            writeClosing(closingByBuyId.value);
          }
          if (row.PmGtcExecutionId) {
            const gtc = await import("@/orderModes/gtc/ordersApi");
            if (!current()) continue;
            await gtc.saveOrders(account, orders.map(order => ({ ...order, pmGtcExecutionId: row.PmGtcExecutionId })));
          }
          else await saveOrders(account, orders);
          if (!current()) continue;
          clearClosing(buyId);
          try { await orderStore.fetchOrders(orderStore.orderDate); } catch { /* 下次刷新 */ }
        }
        else if (final.outcome === "unfilled") {
          clearClosing(buyId);
        }
        else {
          // pending：保留 closing，并退避续查；绝不重新开放卖出。
          scheduleResumePmManualSellClosings();
        }
      }
      catch {
        // 只续查原卖单，不重新提交。
        scheduleResumePmManualSellClosings();
      }
      finally {
        removeId(sellingOrderIds, buyId);
      }
    }
  }
  finally {
    resumeInFlight = false;
  }
}

export async function confirmAndSellPmBuyOrder(row: OrderRow): Promise<boolean> {
  const orderId = buyKey(row.OrderID);
  if (!orderId || !canManualSellPmBuy(row))
    return false;
  if (setHas(sellingOrderIds, orderId))
    return false;

  addId(sellingOrderIds, orderId);
  try {
    const account = useAccountStore().findAccount(Number(row.PlayerID));
    if (!account?.token || account.provider !== "Polymarket") {
      ElMessage.error("找不到对应 Polymarket 账号");
      return false;
    }
    let current = sellContextGuard(account, orderId);
    const shares = resolvePmRemainingShares(row);
    const sharesText = formatPolymarketApiDecimal(shares);
    const { ElMessageBox } = await import("element-plus");
    try {
      await ElMessageBox.confirm(
        `市价全卖该买单对应份额 ${sharesText}？`,
        "PM 卖出",
        { type: "warning", confirmButtonText: "卖出", cancelButtonText: "取消" },
      );
    }
    catch {
      return false;
    }

    if (!current() || !canManualSellPmBuy(row)) {
      ElMessage.warning("账号、钱包或订单状态已变化，本次未提交卖出");
      return false;
    }

    const result = await sellPolymarketBuyPosition({
      account,
      buyRow: row,
      onSubmitted: (info) => {
        if (!current()) return;
        enterClosing(orderId, info.sellOrderId, {
          fallbackPrice: info.fallbackPrice,
          sharesWanted: info.sharesWanted,
          account,
        });
        current = sellContextGuard(account, orderId);
      },
    });
    if (!current()) return false;

    if (result.ok && result.ordersToSave?.length) {
      await applyFinalFilled(
        row,
        account,
        result.ordersToSave,
        result.sharesSold ?? shares,
        shares,
        Boolean(result.partialFill),
      );
      return true;
    }

    if (result.unfilled) {
      clearClosing(orderId);
      ElMessage.warning(result.error ?? "未成交，可重新卖出");
      return false;
    }

    if (result.pending && result.sellOrderId) {
      if (!closingByBuyId.value.has(orderId))
        enterClosing(orderId, result.sellOrderId, { sharesWanted: shares, account });
      ElMessage.warning(result.error ?? "卖单仍待场馆确认，已保持平仓中");
      scheduleResumePmManualSellClosings();
      return false;
    }

    // 异常仍带 sellOrderId：再跑终态，保证离开平仓中
    if (result.sellOrderId) {
      const closing = closingByBuyId.value.get(orderId);
      enterClosing(orderId, result.sellOrderId, {
        fallbackPrice: closing?.fallbackPrice,
        sharesWanted: closing?.sharesWanted ?? shares,
        account,
      });
      const stillClosing = sellContextGuard(account, orderId);
      const final = await awaitPolymarketManualSellFinalOutcome({
        account,
        buyRow: row,
        sellOrderId: result.sellOrderId,
        fallbackPrice: closing?.fallbackPrice,
        sharesWanted: closing?.sharesWanted ?? shares,
      });
      if (!stillClosing()) return false;
      if (final.outcome === "filled") {
        await applyFinalFilled(
          row,
          account,
          final.ordersToSave,
          final.sharesSold,
          shares,
          final.partialFill,
        );
        return true;
      }
      if (final.outcome === "pending") {
        ElMessage.warning(final.reason || "卖单仍待场馆确认，已保持平仓中");
        scheduleResumePmManualSellClosings();
        return false;
      }
      clearClosing(orderId);
      ElMessage.warning(final.reason || "未成交，可重新卖出");
      return false;
    }

    clearClosing(orderId);
    ElMessage.error(result.error ?? "卖出失败");
    return false;
  }
  catch (err) {
    // 若已进入 closing（有卖单号），保留会话等 resume；否则清掉
    const closing = closingByBuyId.value.get(orderId);
    if (!closing?.sellOrderId)
      clearClosing(orderId);
    else
      scheduleResumePmManualSellClosings();
    ElMessage.error(err instanceof Error ? err.message : String(err));
    return false;
  }
  finally {
    removeId(sellingOrderIds, orderId);
  }
}
