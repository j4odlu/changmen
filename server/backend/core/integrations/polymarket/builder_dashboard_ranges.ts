export interface BuilderDashboardRangeBody {
  all?: unknown;
  period?: unknown;
  range?: unknown;
  startMs?: unknown;
  endMs?: unknown;
  date?: unknown;
  month?: unknown;
}

export interface BuilderDashboardRange {
  startMs: number;
  endMs: number;
  kind: "all" | "custom" | "utcDay" | "utcWeek" | "utcMonth";
  timezone: "utc" | null;
  label: string;
  dateKey?: string;
  monthKey?: string;
  weekStartKey?: string;
  weekEndKey?: string;
}

export interface BuilderDashboardUtcDayRange extends BuilderDashboardRange {
  kind: "utcDay";
  timezone: "utc";
  dateKey: string;
}

export interface BuilderDashboardUtcWeekRange extends BuilderDashboardRange {
  kind: "utcWeek";
  timezone: "utc";
  dateKey: string;
  weekStartKey: string;
  weekEndKey: string;
}

export interface BuilderDashboardUtcMonthRange extends BuilderDashboardRange {
  kind: "utcMonth";
  timezone: "utc";
  monthKey: string;
}

function wantsAllRange(body: BuilderDashboardRangeBody = {}): boolean {
  const v = body.all;
  if (v === true || v === 1 || v === "1" || v === "true" || v === "yes")
    return true;
  return body.period === "all" || body.range === "all";
}

const DAY_MS = 86400000;

function parseYmd(raw: unknown, fallbackUtc = true): { y: number; m: number; d: number } {
  const parts = String(raw ?? "").trim().split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (
    parts.length >= 3
    && Number.isFinite(y) && y >= 1970
    && Number.isFinite(m) && m >= 1 && m <= 12
    && Number.isFinite(d) && d >= 1 && d <= 31
  ) {
    return { y, m, d };
  }
  if (fallbackUtc) {
    const now = new Date();
    return { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() };
  }
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function formatYmdUtc(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function utcDayRange(dateKey?: unknown): BuilderDashboardUtcDayRange {
  const { y, m, d } = parseYmd(dateKey, true);
  const startMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  return {
    startMs,
    endMs: startMs + DAY_MS,
    kind: "utcDay",
    timezone: "utc",
    dateKey: formatYmdUtc(startMs),
    label: `UTC日 ${formatYmdUtc(startMs)}（00:00Z–次日00:00Z）`,
  };
}

export function utcWeekRange(anchorDateKey?: unknown): BuilderDashboardUtcWeekRange {
  const { y, m, d } = parseYmd(anchorDateKey, true);
  const anchorMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  const dow = new Date(anchorMs).getUTCDay(); // 0=Sunday
  const startMs = anchorMs - dow * DAY_MS;
  const endMs = startMs + 7 * DAY_MS;
  const startKey = formatYmdUtc(startMs);
  const endInclusiveKey = formatYmdUtc(endMs - 1);
  return {
    startMs,
    endMs,
    kind: "utcWeek",
    timezone: "utc",
    dateKey: formatYmdUtc(anchorMs),
    weekStartKey: startKey,
    weekEndKey: endInclusiveKey,
    label: `UTC周 ${startKey}–${endInclusiveKey}（周日00:00Z–周六23:59Z）`,
  };
}

export function utcMonthRange(monthKey?: unknown): BuilderDashboardUtcMonthRange {
  const parts = String(monthKey ?? "").split("-").map(Number);
  const now = new Date();
  const y = Number.isFinite(parts[0]) && parts[0] >= 1970 ? parts[0] : now.getUTCFullYear();
  const m = Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12
    ? parts[1]
    : now.getUTCMonth() + 1;
  const startMs = Date.UTC(y, m - 1, 1, 0, 0, 0, 0);
  const endMs = Date.UTC(y, m, 1, 0, 0, 0, 0);
  const key = `${y}-${String(m).padStart(2, "0")}`;
  return {
    startMs,
    endMs,
    kind: "utcMonth",
    timezone: "utc",
    monthKey: key,
    label: `UTC月 ${key}（1日00:00Z–次月1日00:00Z）`,
  };
}

function resolvePeriod(body: BuilderDashboardRangeBody = {}): string {
  return String(body.period || body.range || "").trim().toLowerCase();
}

export function parseRange(body: BuilderDashboardRangeBody = {}): BuilderDashboardRange {
  if (wantsAllRange(body)) {
    return {
      startMs: 0,
      endMs: Date.now() + DAY_MS,
      kind: "all",
      timezone: null,
      label: "全部时段",
    };
  }
  if (body.startMs && body.endMs) {
    return {
      startMs: Number(body.startMs),
      endMs: Number(body.endMs),
      kind: "custom",
      timezone: null,
      label: "自定义区间",
    };
  }

  const period = resolvePeriod(body);
  // 对齐 Polymarket 官网：UTC 日 / UTC 周 / UTC 月
  if (period === "utcday" || period === "utc_day" || period === "utc-day")
    return utcDayRange(body.date);
  if (period === "utcweek" || period === "utc_week" || period === "utc-week")
    return utcWeekRange(body.date);
  if (
    period === "utcmonth"
    || period === "utc_month"
    || period === "utc-month"
    || period === "month"
    || body.month
  ) {
    return utcMonthRange(body.month);
  }
  return utcDayRange(body.date);
}
