/** [changmen 扩展] 仅交接原单到既有 LoseOrder；交易、回执、计数和取消由旧队列负责。 */
import { LoseOrder } from "@/models/loseOrder";
import { useUserStore } from "@/stores/userStore";
import { useAccountStore } from "@/stores/accountStore";
import { useOrderStore } from "@/stores/orderStore";
import { useMatchStore } from "@/stores/matchStore";
import { useLoseOrderStore } from "@/stores/loseOrderStore";
import { singleLegPositions } from "@/runtime/singleLegStrategy";
import { selectMakeUpCandidates } from "@/stores/betting/makeUpCandidates";
import { sourceKey, sourceMode, singleLegMakeupEnabled, sourceReference, sourceMarket, isUnhedgedSource } from "./source";
import { isSourceBeingSold } from "./sourceActivity";

let lastScan = { owner: "", at: 0 };
export async function handoffSingleLegOrders(setMessage: (message: string) => void): Promise<void> {
  const user = useUserStore();
  const accounts = useAccountStore();
  const owner = String(user.userId || "");
  if (!owner || !user.isLoggedIn || accounts.adminWorkspacePreview || !user.config.makeUp || !singleLegMakeupEnabled(user.extensionPrefs)) return;
  if (lastScan.owner === owner && Date.now() - lastScan.at < 1_000) return;
  lastScan = { owner, at: Date.now() };
  if (!globalThis.navigator?.locks) { setMessage("当前浏览器不支持安全交接，单边订单暂不入队"); return; }
  // 这里只串行登记交接，不建立任何订单交易锁，也不修改旧队列的索引方式。
  await navigator.locks.request(`changmen:single-leg-handoff:${owner}`, { ifAvailable: true }, lock => {
    if (!lock || String(user.userId) !== owner || !user.isLoggedIn || accounts.adminWorkspacePreview
      || !user.config.makeUp || !singleLegMakeupEnabled(user.extensionPrefs)) return;
    try {
      const key = `changmen:single-leg-handoff:v1:${encodeURIComponent(owner)}`;
      const stored: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(stored) || stored.some(value => typeof value !== "string")) throw new Error("交接记录格式错误");
      const handed = new Set<string>(stored);
      // 保留旧实验版本的已提交/已停止登记，避免切换实现后重放原尝试；不清除原记录。
      const legacy: unknown = JSON.parse(localStorage.getItem(`changmen:single-leg-makeup:v1:${encodeURIComponent(owner)}`) || "[]");
      if (!Array.isArray(legacy)) throw new Error("旧交接记录格式错误");
      for (const row of legacy) {
        if (row && typeof row.key === "string" && (row.receipts?.length || row.stopped || row.phase === "done")) {
          const fields: unknown = JSON.parse(row.key);
          if (!Array.isArray(fields) || fields.length !== 3) throw new Error("旧原单身份不完整");
          handed.add(JSON.stringify([owner, ...fields]));
        }
      }
      const queue = useLoseOrderStore();
      for (const order of queue.orders.values()) if (order.singleLegSource !== undefined) handed.add(order.singleLegSource);
      if (handed.size !== stored.length) localStorage.setItem(key, JSON.stringify([...handed]));
      const rows = [...useOrderStore().orders.values()].flat();
      const owned = new Set(singleLegPositions.value.map(row => sourceKey(owner, row)));
      const matches = useMatchStore().matchs;
      for (const row of [...rows].sort((a, b) => Number(a.CreateAt || 0) - Number(b.CreateAt || 0))) {
        const id = sourceKey(owner, row), mode = sourceMode(row.Link);
        if (!mode || !owned.has(id) || handed.has(id) || !singleLegMakeupEnabled(user.extensionPrefs, mode) || row.PlayerDeleted || !isUnhedgedSource(row, rows) || isSourceBeingSold(row)) continue;
        const account = accounts.findAccount(Number(row.PlayerID));
        if (!account || account.provider !== row.Type) continue;
        const reference = sourceReference(row), market = sourceMarket(row, matches);
        if (!reference || !market || queue.orders.has(market.bet.id)) continue;
        const order = new LoseOrder({ ...reference, singleLegSource: id, clientMarket: row.ClientMarket,
          accountId: Number(row.PlayerID), matchId: market.match.id, betId: market.bet.id, target: market.target,
          match: market.match.title, bet: market.bet.getBetName(), linkId: Number(row.Link), createAt: Date.now(),
          isCreateOrder: false, betCount: 1 });
        const { candidates } = selectMakeUpCandidates({ order, bet: market.bet, config: user.config, bandPrefs: user.extensionPrefs.makeupOddsBand, strictBand: true });
        if (!candidates.some(item => order.getBetMoney(item.getOdds(order.target)) > 0)) continue;
        handed.add(id);
        localStorage.setItem(key, JSON.stringify([...handed])); // 登记失败时不能创建可执行队列。
        try { queue.createOrder(order); }
        catch (error) {
          // createOrder 的内存插入可能先于存储失败；只撤回刚创建的这一笔，保留交接登记禁止重放。
          if (queue.orders.get(order.betId)?.singleLegSource === id) queue.removeOrder(order.betId, true);
          throw error;
        }
        setMessage(`${mode} 订单已交给现有上下沿补单队列`);
      }
    }
    catch { setMessage("单边订单交接未完成，已停止本轮新增交接，请核对本机记录"); }
  });
}
