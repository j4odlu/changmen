<script setup lang="ts">
import type { ActiveBetLeg, ActiveBetRun } from "@/types/activeBetRun";
import type { OrderObservationEvent } from "@changmen/shared/order_observation";
import { storeToRefs } from "pinia";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import OrderExecutionTimeline from "@/components/order/OrderExecutionTimeline.vue";
import OrderProgressComparison from "@/components/order/OrderProgressComparison.vue";
import PlatformIcon from "@/components/platform/PlatformIcon.vue";
import FloatingPanelLauncher from "@/components/FloatingPanelLauncher.vue";
import { useRecentBetProgress } from "./useRecentBetProgress";
import { accountProgressDisplayName } from "@/shared/accountDisplayName";
import { activeBetLegAttemptViews, activeBetLegStages } from "@/shared/activeBetRunStages";
import { activeBetRunMode, activeBetRunModeLabel, observationLegGroups, observationLegSummary, progressEvidenceWarnings, progressOrchestrationLabel } from "@/shared/activeBetRunPresentation";
import { formatActiveBetLinkLabel } from "@/shared/linkDisplay";
import {
  useActiveBetRunStore,
} from "@/stores/activeBetRunStore";
import { useAccountStore } from "@/stores/accountStore";
import { useLoseOrderStore } from "@/stores/loseOrderStore";
import { useOrderObservationStore } from "@/stores/orderObservationStore";
import { useOrderStore } from "@/stores/orderStore";
import { useUserStore } from "@/stores/userStore";
import { gtcProgress } from "@/orderModes/gtc/gtcProgressState";
import { findRealtimeGtc, mergeRealtimeGtcStages, realtimeGtcLeg, realtimeGtcMessage } from "@/orderModes/gtc/realtimeProgress";
import { gtcSyncNotice } from "@/orderModes/gtc/syncStatus";
import "@/styles/active-bet-run.css";

const PANEL_POS_KEY = "changmen:active-bet-run:pos:v4";
const PANEL_SIZE_KEY = "changmen:active-bet-run:size:v1";
/** [changmen 扩展] 双腿阶段、摘要与时间线共用可滚动舞台。 */
const PANEL_W = 500;
const PANEL_H = 560;
const PANEL_MIN_W = 360;
const PANEL_MIN_H = 260;

const activeStore = useActiveBetRunStore();
const accountStore = useAccountStore();
const loseStore = useLoseOrderStore();
const userStore = useUserStore();
const observationStore = useOrderObservationStore();
const orderStore = useOrderStore();
const { visibleRuns } = storeToRefs(activeStore);

const now = ref(Date.now());
const panelEl = ref<HTMLElement | null>(null);
const collapsed = ref(true);
const offset = ref<{ left: number; top: number } | null>(null);
const panelSize = ref({ width: PANEL_W, height: PANEL_H });
const dragging = ref(false);
const resizing = ref(false);
const progressOwner = computed(() => userStore.isLoggedIn ? String(userStore.userId || userStore.userName) : "");
const { displayRuns, activeIndex, activeRun, unseenLatest, selectRun, showLatest, isTracking } = useRecentBetProgress(visibleRuns, progressOwner);

const expandedTimeline = ref(false);
const copyLabel = ref("复制 Link");
let copyTimer: ReturnType<typeof setTimeout> | undefined;
let tickTimer: ReturnType<typeof setInterval> | undefined;
let dragCleanup: (() => void) | undefined;
let resizeCleanup: (() => void) | undefined;

const runCount = computed(() => displayRuns.value.length);
function ordersForRun(run: ActiveBetRun) { return userStore.isLoggedIn ? orderStore.orders.get(run.linkId || 0) || [] : []; }
const runOrders = computed(() => activeRun.value ? ordersForRun(activeRun.value) : []);
const runFacts = computed(() => userStore.isLoggedIn
  ? observationStore.forLink(String(userStore.userId || ""), activeRun.value?.linkId)
  : []);
const factGroups = computed(() => observationLegGroups(runFacts.value, activeRun.value?.legs || []));
function legFacts(leg: ActiveBetLeg) { return factGroups.value.groups.get(leg.side) || []; }
function gtcForRun(run: ActiveBetRun) { return userStore.isLoggedIn && gtcProgress.owner === String(userStore.userId)
  ? findRealtimeGtc(run, String(userStore.userId), gtcProgress.records) : undefined; }
const activeGtc = computed(() => activeRun.value && gtcForRun(activeRun.value));
const gtcLegs = computed(() => new Map((activeRun.value?.legs || []).flatMap(leg => activeGtc.value
  ? [[leg.side, realtimeGtcLeg(activeGtc.value, leg, runOrders.value)] as const] : [])));
const legSummaries = computed(() => new Map((activeRun.value?.legs || []).map(leg => {
  const base = observationLegSummary(legFacts(leg), leg.status, leg.precheckOnly, runOrders.value);
  const gtc = gtcLegs.value.get(leg.side);
  return [leg.side, gtc ? { ...base, ...gtc, odds: gtc.odds ?? base.odds, amount: gtc.amount ?? base.amount } : base];
})));
function legSummary(leg: ActiveBetLeg) { return legSummaries.value.get(leg.side)!; }
const legStages = computed(() => new Map((activeRun.value?.legs || []).map(leg => {
  const base = activeBetLegStages(activeRun.value!, leg, legFacts(leg), runOrders.value, factGroups.value.unassigned);
  const gtc = gtcLegs.value.get(leg.side);
  return [leg.side, gtc ? mergeRealtimeGtcStages(base, gtc) : base];
})));
const legAttempts = computed(() => new Map((activeRun.value?.legs || []).map(leg => [leg.side, activeBetLegAttemptViews(activeRun.value!, leg, legFacts(leg))])));
function legAttemptLabel(leg: ActiveBetLeg) { return legAttempts.value.get(leg.side)?.latestLabel || "尝试类型未记录"; }
function legProvider(leg: ActiveBetLeg) { return legSummary(leg).provider || leg.platform; }
function legAccountName(leg: ActiveBetLeg) { return accountProgressDisplayName(accountStore.findAccount(legSummary(leg).accountId)); }
function eventAccountName(event: OrderObservationEvent) { return accountProgressDisplayName(accountStore.findAccount(event.accountId)); }
const unassignedFacts = computed(() => factGroups.value.unassigned);
const hasMoreTimeline = computed(() => unassignedFacts.value.length > 6
  || (activeRun.value?.legs || []).some(leg => legFacts(leg).length > 6));
const evidenceWarnings = computed(() => [...progressEvidenceWarnings(runFacts.value), ...(activeGtc.value
  ? [gtcProgress.queryIssues[activeGtc.value.id] && `PM ${gtcSyncNotice(gtcProgress.queryIssues[activeGtc.value.id]!)}`,
      gtcProgress.otherQueryIssues[activeGtc.value.id] && `${activeGtc.value.plan.otherProvider} ${gtcSyncNotice(gtcProgress.otherQueryIssues[activeGtc.value.id]!)}`]
      .filter((notice): notice is string => Boolean(notice)) : [])]);
function legPlacementLabel(leg: ActiveBetLeg) { return gtcLegs.value.get(leg.side)?.label || progressOrchestrationLabel(leg, legFacts(leg), activeStore.legPlacementLabel(leg, activeRun.value ?? undefined), runOrders.value); }
function summaryLegLabel(run: ActiveBetRun, leg: ActiveBetLeg) {
  const gtc = gtcForRun(run);
  return gtc ? realtimeGtcLeg(gtc, leg, ordersForRun(run)).label : leg.precheckOnly ? "仅预检" : activeStore.legStatusLabel(leg.status);
}
const executionId = computed(() => [...runFacts.value].reverse().find(event => event.executionId)?.executionId);
const elapsedLabel = computed(() => {
  const run = activeRun.value;
  const end = run?.terminalAt || (run && !isTracking(run) ? run.updatedAt : now.value);
  return `${Math.max(0, Math.floor((end - (run?.startedAt || now.value)) / 1000))}s`;
});
const localHistoryTruncated = computed(() => userStore.isLoggedIn && observationStore.truncatedOwners.includes(String(userStore.userId || "")));

const panelStyle = computed(() => {
  const style: Record<string, string> = {
    position: "fixed",
    zIndex: "1200",
    boxSizing: "border-box",
    width: collapsed.value ? "56px" : `${panelSize.value.width}px`,
    height: collapsed.value ? "56px" : `${panelSize.value.height}px`,
  };
  if (offset.value && !collapsed.value) {
    style.left = `${offset.value.left}px`;
    style.top = `${offset.value.top}px`;
    style.right = "auto";
  }
  else {
    style.top = collapsed.value ? "144px" : "72px";
    style.right = "16px";
    style.left = "auto";
  }
  return style;
});

onMounted(() => {
  if (userStore.config.makeUp)
    activeStore.bootstrapFromLoseOrders(loseStore.orders);
  tickTimer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
  window.addEventListener("resize", normalizePanelGeometry);
  restorePanelPrefs();
  void nextTick(normalizePanelGeometry);
});

onUnmounted(() => {
  if (tickTimer)
    clearInterval(tickTimer);
  window.removeEventListener("resize", normalizePanelGeometry);
  dragCleanup?.();
  resizeCleanup?.();
  if (copyTimer)
    clearTimeout(copyTimer);
});

watch(() => activeRun.value && [activeRun.value.betId, activeRun.value.linkId, activeRun.value.startedAt].join(":"), () => {
  expandedTimeline.value = false;
  copyLabel.value = "复制 Link";
});
watch(
  () => userStore.config.makeUp,
  (enabled) => {
    if (enabled)
      activeStore.bootstrapFromLoseOrders(loseStore.orders);
  },
);

function restorePanelPrefs() {
  try {
    const raw = localStorage.getItem(PANEL_POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { left?: unknown; top?: unknown };
      const left = Number(parsed.left);
      const top = Number(parsed.top);
      if (Number.isFinite(left) && Number.isFinite(top))
        offset.value = { left, top };
    }
    const sizeRaw = localStorage.getItem(PANEL_SIZE_KEY);
    if (sizeRaw) {
      const parsed = JSON.parse(sizeRaw) as { width?: unknown; height?: unknown };
      const width = Number(parsed.width);
      const height = Number(parsed.height);
      if (Number.isFinite(width) && Number.isFinite(height))
        panelSize.value = { width, height };
    }
  }
  catch {
    /* ignore */
  }
}

function persistOffset() {
  if (!offset.value)
    return;
  try {
    localStorage.setItem(PANEL_POS_KEY, JSON.stringify(offset.value));
  }
  catch {
    /* ignore */
  }
}

function persistSize() {
  try {
    localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(panelSize.value));
  }
  catch {
    /* ignore */
  }
}

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
  if (!collapsed.value)
    void nextTick(normalizePanelGeometry);
}

function clampOffset(left: number, top: number): { left: number; top: number } {
  const el = panelEl.value;
  const w = el?.offsetWidth ?? PANEL_W;
  const h = el?.offsetHeight ?? 40;
  return {
    left: Math.min(Math.max(0, left), Math.max(0, window.innerWidth - w)),
    top: Math.min(Math.max(0, top), Math.max(0, window.innerHeight - h)),
  };
}

function clampPanelSize(width: number, height: number, maxWidth: number, maxHeight: number) {
  return {
    width: Math.min(Math.max(PANEL_MIN_W, width), Math.max(1, maxWidth)),
    height: Math.min(Math.max(PANEL_MIN_H, height), Math.max(1, maxHeight)),
  };
}

function normalizePanelGeometry() {
  if (collapsed.value) {
    return;
  }
  const rect = panelEl.value?.getBoundingClientRect();
  const left = Math.min(Math.max(0, offset.value?.left ?? rect?.left ?? 0), Math.max(0, window.innerWidth - PANEL_MIN_W));
  const top = Math.min(Math.max(0, offset.value?.top ?? rect?.top ?? 0), Math.max(0, window.innerHeight - PANEL_MIN_H));
  panelSize.value = clampPanelSize(
    panelSize.value.width,
    panelSize.value.height,
    window.innerWidth - left,
    window.innerHeight - top,
  );
  offset.value = {
    left: Math.min(Math.max(0, left), Math.max(0, window.innerWidth - panelSize.value.width)),
    top: Math.min(Math.max(0, top), Math.max(0, window.innerHeight - panelSize.value.height)),
  };
}

function onDragHandlePointerDown(ev: PointerEvent) {
  if (ev.button !== 0)
    return;
  if ((ev.target as HTMLElement | null)?.closest("button"))
    return;
  const el = panelEl.value;
  if (!el)
    return;

  ev.preventDefault();
  const rect = el.getBoundingClientRect();
  const originLeft = rect.left;
  const originTop = rect.top;
  const startX = ev.clientX;
  const startY = ev.clientY;
  offset.value = { left: originLeft, top: originTop };
  dragging.value = true;

  const onMove = (moveEv: PointerEvent) => {
    offset.value = clampOffset(
      originLeft + (moveEv.clientX - startX),
      originTop + (moveEv.clientY - startY),
    );
  };
  const onUp = () => {
    dragging.value = false;
    dragCleanup?.();
    dragCleanup = undefined;
    if (offset.value)
      offset.value = clampOffset(offset.value.left, offset.value.top);
    persistOffset();
  };

  dragCleanup?.();
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
  window.addEventListener("pointercancel", onUp, { once: true });
  dragCleanup = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
}

function onResizePointerDown(ev: PointerEvent) {
  if (ev.button !== 0 || collapsed.value)
    return;
  const el = panelEl.value;
  if (!el)
    return;

  ev.preventDefault();
  ev.stopPropagation();
  const rect = el.getBoundingClientRect();
  const originLeft = rect.left;
  const originTop = rect.top;
  const originWidth = rect.width;
  const originHeight = rect.height;
  const startX = ev.clientX;
  const startY = ev.clientY;
  offset.value = { left: originLeft, top: originTop };
  resizing.value = true;

  const onMove = (moveEv: PointerEvent) => {
    const nextSize = clampPanelSize(
      originWidth + (moveEv.clientX - startX),
      originHeight + (moveEv.clientY - startY),
      window.innerWidth - originLeft,
      window.innerHeight - originTop,
    );
    panelSize.value = nextSize;
    offset.value = { left: originLeft, top: originTop };
  };
  const onUp = () => {
    resizing.value = false;
    resizeCleanup?.();
    resizeCleanup = undefined;
    persistOffset();
    persistSize();
  };

  resizeCleanup?.();
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
  window.addEventListener("pointercancel", onUp, { once: true });
  resizeCleanup = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
}

function eventTime(at: number): string {
  return new Date(at).toLocaleTimeString("zh-CN", { hour12: false });
}
async function copyLink() {
  if (!activeRun.value?.linkId)
    return;
  try { await navigator.clipboard.writeText(String(activeRun.value.linkId)); copyLabel.value = "已复制"; }
  catch { copyLabel.value = "复制失败"; }
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copyLabel.value = "复制 Link"; }, 2000);
}
function shortOrderId(id: string | undefined): string {
  if (!id)
    return "尚未记录";
  return id.length > 20 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id;
}
function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function colToneClass(run: ActiveBetRun): string {
  const gtc = gtcForRun(run);
  if (gtc) {
    const tones = run.legs.map(leg => realtimeGtcLeg(gtc, leg, ordersForRun(run)).tone);
    return tones.includes("danger") ? "active-bet-run__col--danger" : gtc.groupComplete
      ? "active-bet-run__col--success" : "active-bet-run__col--pending";
  }
  const active = run.legs.filter(l => l.status !== "skipped" && !l.precheckOnly);
  const hasRejected = active.some(l => l.status === "rejected" || l.status === "failed");
  if (hasRejected)
    return "active-bet-run__col--danger";
  const allConfirmed = active.length > 0 && active.every(l => l.status === "confirmed");
  if (allConfirmed && (run.phase === "syncing" || run.phase === "settling"))
    return "active-bet-run__col--success";
  const hasPmPending = active.some(l => l.status === "pending_confirm");
  if (run.phase === "makeup" || hasPmPending)
    return "active-bet-run__col--makeup";
  if (run.phase === "placing" || run.phase === "settling" || run.phase === "checking")
    return "active-bet-run__col--pending";
  return "";
}

function phaseLabel(run: ActiveBetRun): string {
  const gtc = gtcForRun(run);
  // [changmen 扩展] 公共拒单阶段倒计时优先显示，PM 单腿成交/挂单事实仍独立展示。
  if (gtc && !(run.phase === "settling" && run.countdownUntil && run.countdownUntil > now.value))
    return realtimeGtcMessage(gtc, ordersForRun(run));
  if (run.terminalAt)
    return run.overallLabel;
  if (!isTracking(run))
    return run.overallLabel + " · 已移出实时跟踪";
  if (run.countdownUntil && (run.phase === "settling" || run.phase === "syncing")) {
    const left = Math.max(0, Math.ceil((run.countdownUntil - now.value) / 1000));
    if (left > 0) {
      if (run.phase === "syncing")
        return `同步倒计时 ${left}s`;
      return `等待确认 ${left}s`;
    }
  }
  return run.overallLabel;
}

function hasMakeupFlow(run: ActiveBetRun): boolean {
  return run.phase === "makeup" || run.legs.some(leg =>
    leg.status === "makeup" || leg.events?.some(event => event.stage === "补单"),
  );
}

function flowLabels(run: ActiveBetRun): string[] {
  const stages = run.legs.filter(leg => !leg.precheckOnly && leg.status !== "skipped")
    .flatMap(leg => legStages.value.get(leg.side) || []);
  const confirmation = stages.some(stage => stage.stage === "拒单检测") ? "拒单检测"
    : activeGtc.value ? "GTC 成交核对" : stages.some(stage => stage.id === "confirmation") ? "成交确认" : undefined;
  return ["预检", "提交下注", "绑定订单", ...(confirmation ? [confirmation] : []),
    ...(hasMakeupFlow(run) ? ["补单"] : []), "编排收尾"];
}

function currentFlowIndex(run: ActiveBetRun): number {
  const labels = flowLabels(run);
  if (run.terminalAt)
    return labels.length - 1;
  if (run.phase === "preparing" || run.phase === "checking")
    return 0;
  if (run.phase === "placing")
    return 1;
  if (run.phase === "settling")
    return Math.max(2, labels.findIndex(label => label === "拒单检测" || label === "成交确认"));
  if (run.phase === "makeup")
    return labels.indexOf("补单");
  return Math.max(2, labels.length - 2);
}

function flowStepClass(run: ActiveBetRun, index: number): string {
  const label = flowLabels(run)[index];
  if (label === "编排收尾") {
    if (activeGtc.value && [...gtcLegs.value.values()].some(leg => leg.tone === "danger")) return "danger";
    if (!run.terminalAt)
      return "pending";
    return run.legs.some(leg => !leg.precheckOnly && (leg.status === "failed" || leg.status === "rejected")) ? "danger" : "current";
  }
  const stageId = label === "预检" ? "precheck" : label === "提交下注" ? "submission" : label === "绑定订单" ? "binding"
    : label === "拒单检测" || label === "成交确认" || label === "GTC 成交核对" ? "confirmation" : "makeup";
  const rows = run.legs.flatMap(leg => legStages.value.get(leg.side)?.filter(stage => stage.id === stageId) || []);
  if (rows.some(stage => stage.tone === "danger"))
    return "danger";
  if (rows.some(stage => stage.tone === "warning"))
    return "warning";
  if (rows.some(stage => stage.tone === "pending"))
    return "current";
  if (activeGtc.value && rows.length > 0 && rows.every(stage => stage.tone === "success"))
    return "done";
  if (rows.some(stage => stage.at !== undefined))
    return "done";
  return !run.terminalAt && index === currentFlowIndex(run) ? "current" : "pending";
}

function nextAction(run: ActiveBetRun): string {
  const gtc = gtcForRun(run);
  if (gtc) return run.legs.some(leg => realtimeGtcLeg(gtc, leg, ordersForRun(run)).tone === "danger")
    ? "原单出现拒单或退回，请核查本组订单。" : gtc.groupComplete ? "双腿原单已确认，本组已完成。"
    : gtc.decision === "open" ? "正在核对 GTC 原单与对侧订单。"
      : "本轮提交已结束；继续展示原单核对结果，GTC 不自动补单。";
  const mode = activeBetRunMode(run);
  if (mode === "obSingle") {
    if (run.terminalAt) return "本轮 OB 单边下单已结束；对冲腿按配置跳过，不补单。";
    if (run.phase === "preparing" || run.phase === "checking") return "两腿均须通过预检，再仅提交 OB。";
    return "仅跟踪 OB 原单；对冲腿不下单、不补单。";
  }
  if (mode === "lowOddsSingle") {
    if (run.terminalAt) return "🎯 本轮已结束；高赔腿跳过，不补单。";
    if (run.phase === "preparing" || run.phase === "checking") return "两腿均须通过预检，再选低赔腿提交。";
    return "仅跟踪低赔腿原单；每盘口一次，不重发、不补单。";
  }
  if (mode === "single9999") {
    if (run.terminalAt)
      return "本轮单边下单已结束；仅预检腿不计入成交结果。";
    if (run.phase === "preparing" || run.phase === "checking")
      return "校验下单腿及启用的 9999 预检腿；仅预检腿不会提交订单。";
    if (run.phase === "placing")
      return "正在向场馆提交下单腿；9999 侧不下单。";
    return "仅跟踪下单腿的确认结果；9999 侧不要求成交。";
  }
  if (mode === "valueBet") {
    if (run.terminalAt)
      return "本轮正EV 单腿下单已结束，请核查该腿执行结果。";
    if (run.phase === "preparing" || run.phase === "checking")
      return "正在校验正EV 下单腿的盘口和下注条件。";
    if (run.phase === "placing")
      return "正在向场馆提交正EV 下单腿。";
    return "正在跟踪正EV 下单腿的场馆确认结果。";
  }
  if (run.terminalAt)
    return "本轮编排已收尾；确认和补单结果仍需核查执行记录。";
  if (run.phase === "preparing" || run.phase === "checking")
    return mode === "arb" ? "正在校验两腿盘口；任一腿未通过都不会进入首轮下单。" : "正在校验盘口和下注条件。";
  if (run.phase === "placing")
    return mode === "arb" ? "双腿预检已通过，正在向场馆提交订单。" : "正在向场馆提交订单。";
  if (run.phase === "settling")
    return "接口受理不等于成交，正在等待场馆最终状态。";
  if (run.phase === "makeup")
    return "存在待处理腿，正在续查原单或按已成交敞口补单。";
  return "场馆处理已结束，正在同步订单结果。";
}

function legSideLabel(side: ActiveBetLeg["side"]): string {
  return side === "A" ? "A腿" : "B腿";
}

function orderLabel(run: ActiveBetRun, index: number): string {
  return formatActiveBetLinkLabel(run.linkId) ?? `订单 ${index + 1}`;
}
</script>

<template>
  <Teleport to="body">
    <aside ref="panelEl" class="active-bet-run" :class="{ 'active-bet-run--collapsed': collapsed, 'active-bet-run--dragging': dragging, 'active-bet-run--resizing': resizing }" :style="panelStyle" aria-label="实时下单进度">
      <FloatingPanelLauncher
        v-if="collapsed"
        label="实时下单进度"
        caption="进度"
        kind="progress"
        :count="runCount"
        :active="displayRuns.some(run => !run.terminalAt && isTracking(run))"
        @open="toggleCollapsed"
      />
      <header v-else class="active-bet-run__chrome" title="按住拖动" @pointerdown="onDragHandlePointerDown">
        <div class="active-bet-run__heading">
          <span class="active-bet-run__live-dot" :class="{ 'is-active': displayRuns.some(run => !run.terminalAt && isTracking(run)) }" />
          <strong>实时下单进度</strong>
          <span class="active-bet-run__count">{{ runCount }}</span>
        </div>
        <button type="button" class="active-bet-run__fold" title="收起" aria-label="收起实时下单进度" :aria-expanded="true" @click.stop="toggleCollapsed">
          —
        </button>
      </header>
      <div v-show="!collapsed" class="active-bet-run__content">
        <nav class="active-bet-run__toolbar" aria-label="切换执行任务">
          <span>最近三单 · 点击摘要查看详情</span>
          <button type="button" @click="showLatest">{{ unseenLatest ? '有新单 · 查看最新' : '最新' }}</button>
        </nav>
        <div class="active-bet-run__body">
          <div v-if="runCount" class="active-bet-run__summaries" aria-label="最近订单进度">
            <button
              v-for="(run, index) in displayRuns" :key="[run.betId, run.linkId, run.startedAt].join(':')"
              type="button" class="active-bet-run__summary" :class="[colToneClass(run), { 'is-selected': activeIndex === index }]"
              :aria-pressed="activeIndex === index" @click="selectRun(run)"
            >
              <span class="active-bet-run__summary-heading"><strong :title="orderLabel(run, index)">{{ orderLabel(run, index) }}</strong><time>{{ eventTime(run.startedAt) }}</time></span>
              <span class="active-bet-run__summary-context">
                <span class="active-bet-run__summary-match" :title="stripHtml(run.matchTitle)">{{ stripHtml(run.matchTitle) || '未记录比赛' }}</span>
                <span class="active-bet-run__phase" :title="phaseLabel(run)">{{ phaseLabel(run) }}</span>
              </span>
              <span class="active-bet-run__summary-legs">
                <span v-for="leg in run.legs" :key="leg.side" :title="`${legSideLabel(leg.side)} · ${leg.platform} · ${summaryLegLabel(run, leg)}`">{{ legSideLabel(leg.side) }} · {{ leg.platform }} · {{ summaryLegLabel(run, leg) }}</span>
              </span>
            </button>
          </div>
          <div v-if="!activeRun" class="active-bet-run__empty">
            <strong>暂无实时下单任务</strong>
            <span>开始执行后显示两腿进度、确认及补单记录</span>
          </div>
          <article v-else :key="[activeRun.betId, activeRun.linkId, activeRun.startedAt].join(':')" class="active-bet-run__col" :class="colToneClass(activeRun)">
            <p v-if="!activeRun.terminalAt && !isTracking(activeRun)" class="active-bet-run__notice">此任务已移出实时跟踪，以下为最后收到的进度，请到订单列表核查结果。</p>
            <header class="active-bet-run__col-head">
              <div class="active-bet-run__order-heading">
                <strong :title="`完整 Link：${activeRun.linkId || '未记录'}`">{{ orderLabel(activeRun, activeIndex) }}</strong><button type="button" :disabled="!activeRun.linkId" title="复制完整 Link，用于后台执行诊断" @click="copyLink">
                  {{ copyLabel }}
                </button>
              </div>
              <span class="active-bet-run__phase">编排 · {{ phaseLabel(activeRun) }}</span>
            </header>
            <div class="active-bet-run__match">
              {{ stripHtml(activeRun.matchTitle) }}
            </div>
            <div class="active-bet-run__market">
              {{ stripHtml(activeRun.betName) }}
            </div>
            <div class="active-bet-run__mode" :data-mode="activeBetRunMode(activeRun)">
              下单模式 · <strong>{{ activeBetRunModeLabel(activeRun) }}{{ activeGtc ? ' · PM GTC' : '' }}</strong>
              <span v-if="activeBetRunMode(activeRun) === 'lowOddsSingle'">双腿预检，仅提交低赔腿；每盘口一次{{ userStore.extensionPrefs?.lowOddsSingleMakeup ? '，成交后按上下沿补单' : '，不补单' }}</span>
              <span v-else-if="activeBetRunMode(activeRun) === 'obSingle'">双腿预检，仅提交 OB；对冲腿按配置跳过，不补单</span>
              <span v-else-if="activeBetRunMode(activeRun) === 'single9999'">只提交下单腿，9999 侧不下单</span>
            </div>
            <div class="active-bet-run__run-meta">
              <span>完整 Link {{ activeRun.linkId || '未记录' }}</span><span v-if="executionId">执行 {{ executionId }}</span><span v-if="activeGtc">GTC {{ activeGtc.id }} · 原单核对 {{ activeGtc.observedAt ? eventTime(activeGtc.observedAt) : '尚未返回' }}</span>
              <span>开始 {{ eventTime(activeRun.startedAt) }}</span><span>已用时 {{ elapsedLabel }}</span><span>更新 {{ eventTime(activeRun.updatedAt) }}</span>
            </div>
            <ol class="active-bet-run__flow" aria-label="编排流程">
              <li v-for="(label, index) in flowLabels(activeRun)" :key="label" class="active-bet-run__flow-step" :class="`active-bet-run__flow-step--${flowStepClass(activeRun, index)}`">
                <span class="active-bet-run__flow-dot" />{{ label }}
              </li>
            </ol>
            <p class="active-bet-run__next-action">
              编排提示 · {{ nextAction(activeRun) }}
            </p>
            <header class="active-bet-run__section-head">
              <strong>{{ activeBetRunMode(activeRun) === 'arb' ? '双腿实时进度' : activeBetRunMode(activeRun) === 'single9999' ? '单边下单 / 预检进度' : '执行实时进度' }}</strong>
              <button v-if="hasMoreTimeline" type="button" @click="expandedTimeline = !expandedTimeline">
                {{ expandedTimeline ? '每阶段最近 6 条' : '展开全部记录' }}
              </button>
            </header>
            <OrderProgressComparison :run="activeRun" :facts="factGroups.groups" :orders="runOrders" :execution-events="factGroups.unassigned" :current-stages="activeGtc ? legStages : undefined" :expanded-timeline="expandedTimeline" :visible="!collapsed" :account-name="eventAccountName">
              <template #leg-summary="{ leg }">
                <div class="active-bet-run__comparison-summary">
                  <p v-if="legFacts(leg).length" class="active-bet-run__attempt-heading"><PlatformIcon :platform="legProvider(leg)" />最近尝试 · {{ legAttemptLabel(leg) }}</p>
                  <strong class="active-bet-run__leg-status" :data-tone="legSummary(leg).tone" :title="legSummary(leg).basis">{{ legSummary(leg).label }}</strong>
                  <p v-if="legSummary(leg).failureReason" class="active-bet-run__leg-failure">
                    失败原因 · {{ legSummary(leg).failureReason }}
                  </p>
                  <div class="active-bet-run__leg-quote">
                    <span>赔率 @{{ legSummary(leg).odds ?? (legFacts(leg).length ? '—' : leg.odds ?? '—') }}</span>
                    <span>{{ legSummary(leg).amount ?? (!legFacts(leg).length && leg.betMoney != null ? `${leg.betMoney}（币种未记录）` : '金额未记录') }}</span>
                  </div>
                  <details class="active-bet-run__leg-diagnostic">
                    <summary>诊断详情</summary>
                    <p class="active-bet-run__leg-basis">
                      {{ legSummary(leg).basis }}
                    </p>
                    <dl class="active-bet-run__leg-stats">
                      <dt>记录赔率</dt><dd>{{ legSummary(leg).odds ?? (legFacts(leg).length ? '—' : leg.odds ?? '—') }}</dd>
                      <dt>记录金额</dt><dd>{{ legSummary(leg).amount ?? (!legFacts(leg).length && leg.betMoney != null ? `${leg.betMoney}（币种未记录）` : '本次未记录') }}</dd>
                      <dt>订单</dt><dd :title="legSummary(leg).orderId">
                        {{ shortOrderId(legSummary(leg).orderId) }}
                      </dd>
                      <dt>{{ activeGtc ? '原单落库' : '落库回执' }}</dt><dd>{{ legSummary(leg).bound ? activeGtc ? '原单已落库' : '已记录保存成功' : '尚未记录成功' }}</dd>
                    </dl>
                  </details>
                  <footer class="active-bet-run__leg-footer">
                    <span v-if="!legFacts(leg).length">最近尝试 · {{ legAttemptLabel(leg) }}</span><span v-if="legSummary(leg).accountId" class="active-bet-run__account-name">账号 {{ legAccountName(leg) }}</span><span v-if="legProvider(leg) !== leg.platform">本次 {{ legProvider(leg) }} · 首轮 {{ leg.platform }}</span><span v-if="legSummary(leg).retries">重试 {{ legSummary(leg).retries }} 次</span><span v-if="legSummary(leg).makeups">补单任务 {{ legSummary(leg).makeups }}</span>
                  </footer>
                </div>
              </template>
            </OrderProgressComparison>
            <p v-if="localHistoryTruncated" class="active-bet-run__notice">
              本地历史已裁剪，完整记录请结合后台诊断核查。
            </p>
            <p v-for="warning in evidenceWarnings" :key="warning" class="active-bet-run__notice">
              {{ warning }}
            </p>
            <details v-if="unassignedFacts.length" class="active-bet-run__orchestration">
              <summary>整单 / 归属待核查记录 · {{ unassignedFacts.length }} 条</summary>
              <OrderExecutionTimeline
                :key="`${activeRun.betId}-unassigned`"
                title="整单 / 归属待核查" subtitle="未分配到主客方向"
                :events="unassignedFacts" :started-at="activeRun.startedAt" :expanded="true"
                :visible="!collapsed"
              />
            </details>
            <details class="active-bet-run__orchestration">
              <summary>编排补充记录</summary>
              <ul>
                <li v-for="(event, index) in activeRun.events" :key="`run-${index}`">
                  <time>{{ eventTime(event.at) }}</time> {{ event.stage }} · {{ event.detail }}
                </li>
              </ul>
              <div v-for="leg in activeRun.legs" :key="leg.side">
                <strong>{{ legSideLabel(leg.side) }} · {{ legPlacementLabel(leg) }}</strong><ul>
                  <li v-for="(event, index) in leg.events" :key="index">
                    <time>{{ eventTime(event.at) }}</time> {{ event.stage }} · {{ event.detail }}
                  </li>
                </ul>
              </div>
            </details>
          </article>
        </div>
        <footer class="active-bet-run__footer" :title="executionId ? `执行编号：${executionId}` : '执行编号尚未记录'">
          <span>当前页面保留最近三单</span><span title="后台展示已接收的记录，上传可能存在延迟">后台可能延迟</span>
        </footer>
        <button type="button" class="active-bet-run__resize-handle" title="拖动调整窗口大小" aria-label="调整实时下单进度框大小" @pointerdown="onResizePointerDown" />
      </div>
    </aside>
  </Teleport>
</template>
