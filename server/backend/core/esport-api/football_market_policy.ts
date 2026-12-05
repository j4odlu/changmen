import type { FootballBetInput, FootballMatchInput } from "./sport_football_markets.js";
/**
 * 体育盘口规范（足球为主；moneyline/spreads/totals 常量亦供棒球 Gamma 共用）。
 * 仅 sport_* 路径使用；禁止写入电竞 client_matches。
 *
 * 竞赛身份 = changmen game_catalog.code；场馆 native 经别名映射进来。
 * 解析失败用 unknown_fb，不再默认塞 uef（uef 仅表示 PM 明确的 UEFA 宽分类）。
 */

export const UNKNOWN_FOOTBALL_GAME = "unknown_fb";

/** 足球 PM/PF 列表：开赛后 4h 滚球（对齐 OB）+ 未来 6h。勿套 OB 未开赛 2h，晚间开赛会被裁光。 */
export const FOOTBALL_LIST_FUTURE_MS = 6 * 3600 * 1000;
export const FOOTBALL_LIST_PAST_MS = 4 * 3600 * 1000;

export function sportStartInWindow(startTime: unknown, pastMs: unknown, futureMs: unknown, now = Date.now()) {
  const t = Number(startTime) || 0;
  if (!(t > 0))
    return true;
  return t >= now - (pastMs as number) && t <= now + (futureMs as number);
}

export function cropSportMatchListWindow(list: unknown, pastMs: unknown, futureMs: unknown, now = Date.now()): unknown[] {
  return (Array.isArray(list) ? list : []).filter(m => (
    sportStartInWindow((m as FootballMatchInput | null | undefined)?.StartTime, pastMs, futureMs, now)
  ));
}

export const FOOTBALL_LEAGUE_CODES = [
  "epl",
  "lal",
  "bun",
  "fl1",
  "sea",
  "ucl",
  "uel",
  "uecl",
  "mls",
  "ere",
  "por",
  "uef",
  "fif",
  "mex",
  "bra",
  "arg",
  "copa",
  "jap",
  "afc",
  "caf",
  "chi",
  "chi2",
  "unknown_fb",
];

/**
 * 跨馆软挂（曾用 uef/fif 挂到真实联赛）已关闭：未知/宽分类不得靠队名粘到中超等。
 * 同 code 硬隔离合并仍有效。
 */
export const FOOTBALL_FALLBACK_GAMES = new Set<unknown>();

/**
 * Polymarket /sports 短码 → changmen Game（与 catalog.platforms.Polymarket 对齐）。
 * Gamma 拉取仍要带上左侧 key（如 col）。
 * copaam = 美洲杯（PM 无 copa 短码；copa 是 changmen 联赛码）。
 */
export const FOOTBALL_PM_SPORT_ALIASES: Record<string, string> = {
  col: "uecl",
  copaam: "copa",
};

/**
 * OB 足球 tournamentId → changmen Game（来自 getFilterMatchListPB 实测）。
 * 资格赛 tid 也先挂到同一杯赛 code；正赛若另开 tid 再追加。
 */
export const FOOTBALL_OB_TOURNAMENT_ALIASES: Record<string, string> = {
  180: "epl",
  320: "lal",
  276: "bun",
  79: "fl1",
  239: "sea",
  6344: "chi",
  563: "mls",
  262: "uel", // 欧洲联赛资格赛（当前快照）
  8120: "uecl", // 欧洲协会联赛资格赛（当前快照）
};

/**
 * @param {string|number} tournamentId
 * @returns {string|null}
 */
export function mapObFootballTournamentToGame(tournamentId: unknown) {
  const id = String(tournamentId ?? "").trim();
  if (!id)
    return null;
  return FOOTBALL_OB_TOURNAMENT_ALIASES[id] || null;
}

/** Gamma /sports 查询用的 PM sport key（含别名源码，排除 unknown） */
export function footballPmSportFetchKeys() {
  const codes = FOOTBALL_LEAGUE_CODES.filter(c => c !== UNKNOWN_FOOTBALL_GAME);
  return [...new Set([...codes, ...Object.keys(FOOTBALL_PM_SPORT_ALIASES)])];
}

/**
 * PM event.sport → changmen code；未识别返回 null。
 * @param {string} sport
 */
export function mapPmFootballSportToGame(sport: unknown) {
  const s = String(sport || "").toLowerCase().trim();
  if (!s)
    return null;
  if (FOOTBALL_PM_SPORT_ALIASES[s])
    return FOOTBALL_PM_SPORT_ALIASES[s];
  if (FOOTBALL_LEAGUE_CODES.includes(s) && s !== UNKNOWN_FOOTBALL_GAME)
    return s;
  return null;
}

export const MARKET_MONEYLINE = "moneyline";
export const MARKET_SPREADS = "spreads";
export const MARKET_TOTALS = "totals";

/**
 * 体育 Bet 行 ID：matchId*100+seq，避免全量线 seq≥10 与邻场撞号（旧 *10 会撞）。
 * @param {number|string} matchId
 * @param {number|string} betSeq
 */
export function encodeSportBetId(matchId: unknown, betSeq: unknown) {
  const m = Number(matchId) || 0;
  const s = Number(betSeq) || 0;
  return m * 100 + s;
}

/**
 * 开赛时间小时桶（与 team-resolver pairKey 同构）。
 * @param {number} startTimeMs
 */
export function sportHourBucket(startTimeMs: unknown) {
  const t = Number(startTimeMs) || 0;
  if (t <= 0)
    return 0;
  return Math.floor(t / (60 * 60 * 1000));
}

/** Gamma / PF 兄弟盘事件后缀 */
const SIBLING_SUFFIX_RE = /\s+-\s+(More Markets|Total Corners|Exact Score|Halftime Result|Second Half Result|First Team to Score|Team Totals?|Corners)\s*$/i;

/** 让球线后缀：`Yunnan Yukun FC (-1.5)` */
const HANDICAP_SUFFIX_RE = /\s*\([+-]?\d+(?:\.\d+)?\)\s*/g;

/**
 * 去掉队名末尾让球标注，避免同场拆成两卡。
 * @param {string} name
 */
export function stripFootballHandicapSuffix(name: unknown) {
  return String(name || "")
    .replace(/\s*\([+-]?\d+(?:\.\d+)?\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const OUTCOME_LABEL_RE = /^(大|小|大球|小球|over|under|o\/u)$/i;

/** 大小球选项名，不能当队名/比赛标题 */
export function isFootballOutcomeLabelName(name: unknown) {
  return OUTCOME_LABEL_RE.test(String(name || "").trim());
}

/** totals / ht_totals / 其它 *_totals */
export function isFootballTotalsMarketCode(code: unknown) {
  const c = String(code || "").toLowerCase();
  return c === MARKET_TOTALS || c.endsWith("_totals");
}

/**
 * 从 "主 vs 客" 标题取队名；标题本身是「大 vs 小」则返回 null。
 * @param {string} title
 * @returns {{ home: string, away: string }|null}
 */
export function parseFootballTitleTeams(title: unknown) {
  const t = baseFootballEventTitle(title);
  const parts = t.split(/\s+vs\.?\s+/i);
  if (parts.length < 2)
    return null;
  const home = stripFootballHandicapSuffix(parts[0]) || String(parts[0] || "").trim();
  const away = stripFootballHandicapSuffix(parts.slice(1).join(" vs "))
    || String(parts.slice(1).join(" vs ") || "").trim();
  if (!home || !away)
    return null;
  if (isFootballOutcomeLabelName(home) || isFootballOutcomeLabelName(away))
    return null;
  return { home, away };
}

/**
 * 丢掉「大 vs 小」这种把大小球选项当成队名的壳场；能从胜负盘还原队名则改标题。
 * @param {object[]} list
 */
export function sanitizeFootballMatchList(list: Iterable<FootballMatchInput | null | undefined> | null | undefined) {
  const out: FootballMatchInput[] = [];
  for (const m of list || []) {
    if (!m || typeof m !== "object")
      continue;
    if (parseFootballTitleTeams(m.Title)) {
      out.push(m);
      continue;
    }
    const bet = (m.Bets || []).find((b) => {
      const h = String(b?.HomeName || "").trim();
      const a = String(b?.AwayName || "").trim();
      if (!h || !a)
        return false;
      if (isFootballOutcomeLabelName(h) || isFootballOutcomeLabelName(a))
        return false;
      if (isFootballTotalsMarketCode(b!.MarketCode))
        return false;
      return true;
    });
    if (bet) {
      out.push({ ...m, Title: `${bet.HomeName} vs ${bet.AwayName}` });
      continue;
    }
  }
  return out;
}

/**
 * @param {string} title
 */
export function baseFootballEventTitle(title: unknown) {
  let t = String(title || "").replace(SIBLING_SUFFIX_RE, "").trim();
  // "A (-1.5) vs B (-1.5)" / "A vs B - More Markets" → "A vs B"
  t = t.replace(HANDICAP_SUFFIX_RE, " ").replace(/\s+/g, " ").trim();
  return t;
}

/**
 * @param {string} title
 */
export function isFootballSiblingEventTitle(title: unknown) {
  const raw = String(title || "");
  if (SIBLING_SUFFIX_RE.test(raw))
    return true;
  // 两侧队名都带让球线 → 盘口兄弟场（勿当独立主场）
  const parts = raw.split(/\s+vs\.?\s+/i);
  if (parts.length < 2)
    return false;
  const lineRe = /\([+-]?\d+(?:\.\d+)?\)/;
  return lineRe.test(parts[0]) && lineRe.test(parts.slice(1).join(" vs "));
}

/**
 * @param {unknown} raw
 * @returns {number|null}
 */
export function parseMarketLine(raw: unknown) {
  if (raw == null || raw === "")
    return null;
  const n = Number(raw);
  if (Number.isFinite(n))
    return n;
  const m = String(raw).match(/([+-]?\d+(?:\.\d+)?)/);
  if (!m)
    return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

/**
 * 从盘口标题解析 line（PF `Henan FC (-1.5)` / `O/U 2.5`）。
 * @param {string} title
 */
export function parseLineFromTitle(title: unknown) {
  const s = String(title || "");
  const ou = s.match(/\bO\/U\s*([+-]?\d+(?:\.\d+)?)/i)
    || s.match(/\b(?:over|under)\s+([+-]?\d+(?:\.\d+)?)/i);
  if (ou)
    return parseMarketLine(ou[1]);
  const paren = s.match(/\(([+-]?\d+(?:\.\d+)?)\)/);
  if (paren)
    return parseMarketLine(paren[1]);
  return parseMarketLine(s);
}

/**
 * @param {string} marketCode
 * @param {number|null|undefined} line
 */
export function marketBetKey(marketCode: unknown, line: unknown) {
  const code = String(marketCode || MARKET_MONEYLINE).toLowerCase();
  if (code === MARKET_MONEYLINE || line == null || !Number.isFinite(Number(line)))
    return `${code}|`;
  return `${code}|${Number(line)}`;
}

/**
 * @param {string} marketCode
 * @param {number|null|undefined} line
 */
export function displayBetName(marketCode: unknown, line: unknown) {
  const raw = String(marketCode || "").toLowerCase();
  const ht = raw.startsWith("ht_");
  const code = ht ? raw.slice(3) : raw;
  const prefix = ht ? "半场" : "";
  if (code === MARKET_SPREADS) {
    const n = Number(line);
    if (!Number.isFinite(n))
      return `${prefix}让球`;
    const sign = n > 0 ? `+${n}` : String(n);
    return `${prefix}让球 ${sign}`;
  }
  if (code === MARKET_TOTALS) {
    const n = Number(line);
    return Number.isFinite(n) ? `${prefix}大小 ${n}` : `${prefix}大小球`;
  }
  return ht ? "半场胜负" : "全场胜负";
}

/**
 * 主让球线：优先 |1.5|，其次 |2.5|；同绝对值取负线（主队让球）优先。
 * @param {number[]} lines
 * @returns {number|null}
 */
export function pickMainSpreadLine(lines: readonly unknown[] | null | undefined) {
  const uniq = [...new Set((lines || []).map(Number).filter(Number.isFinite))];
  if (!uniq.length)
    return null;
  for (const prefer of [1.5, 2.5]) {
    const neg = uniq.find(l => l === -prefer);
    if (neg != null)
      return neg;
    const pos = uniq.find(l => l === prefer);
    if (pos != null)
      return pos;
    const any = uniq.find(l => Math.abs(l) === prefer);
    if (any != null)
      return any;
  }
  uniq.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  return uniq[0];
}

/**
 * 主大小球线：优先 2.5，其次 3.5。
 * @param {number[]} lines
 * @returns {number|null}
 */
export function pickMainTotalLine(lines: readonly unknown[] | null | undefined) {
  const uniq = [...new Set((lines || []).map(Number).filter(Number.isFinite))];
  if (!uniq.length)
    return null;
  for (const prefer of [2.5, 3.5]) {
    if (uniq.includes(prefer))
      return prefer;
  }
  uniq.sort((a, b) => a - b);
  return uniq[0];
}

/**
 * 足球列表展示：胜负 + 全部让球线 + 全部大小球线（按 line 排序）。
 * @param {object[]} bets
 * @returns {object[]}
 */
export function selectFootballDisplayBets<T extends FootballBetInput>(bets: readonly T[] | null | undefined) {
  const list: T[] = Array.isArray(bets) ? bets : [];
  const money = list.filter(b => {
    const code = String(b.MarketCode || "").toLowerCase();
    if (code === MARKET_MONEYLINE)
      return true;
    if (code)
      return false;
    return String(b.Name || "").toLowerCase() === "moneyline";
  });
  const spreads = list
    .filter(b => String(b.MarketCode) === MARKET_SPREADS)
    .slice()
    .sort((a, b) => Number(a.Line) - Number(b.Line));
  const totals = list
    .filter(b => String(b.MarketCode) === MARKET_TOTALS)
    .slice()
    .sort((a, b) => Number(a.Line) - Number(b.Line));

  /** @type {object[]} */
  const out: T[] = [];
  if (money.length)
    out.push(money[0]);
  else {
    const legacy = list.find(b => !b.MarketCode && Number(b.Map) === 0);
    if (legacy)
      out.push(legacy);
  }
  out.push(...spreads);
  out.push(...totals);
  const htMoney = list.filter(b => String(b.MarketCode || "").toLowerCase() === `ht_${MARKET_MONEYLINE}`);
  const htSpreads = list
    .filter(b => String(b.MarketCode) === `ht_${MARKET_SPREADS}`)
    .slice()
    .sort((a, b) => Number(a.Line) - Number(b.Line));
  const htTotals = list
    .filter(b => String(b.MarketCode) === `ht_${MARKET_TOTALS}`)
    .slice()
    .sort((a, b) => Number(a.Line) - Number(b.Line));
  if (htMoney.length)
    out.push(htMoney[0]);
  out.push(...htSpreads);
  out.push(...htTotals);
  const kept = new Set(out);
  for (const b of list) {
    if (kept.has(b))
      continue;
    if (String(b.MarketCode || "").startsWith("ob:")) {
      out.push(b);
      kept.add(b);
    }
  }
  return out;
}

/**
 * 把 line 规范成相对「主队」的让球（翻转主客时取反）。
 * @param {number|null} line
 * @param {boolean} flipped
 */
export function orientSpreadLine(line: unknown, flipped: unknown) {
  if (line == null || !Number.isFinite(Number(line)))
    return null;
  const n = Number(line);
  return flipped ? -n : n;
}

/**
 * PF/PM/OB 文本 → 足球联赛 Game 码；对不上返回 null（调用方用 unknown_fb）。
 * 第一批知名联赛/杯赛含 OB 中文全称与热门短名；顺序：细竞赛先于宽分类。
 * chi 勿用裸 \bchi\b（V8 对 Chişinău 的 ş 仍可能切出 chi）；用 \p{L} 环视。
 * @param {string} text
 */
export function resolveFootballLeagueFromText(text: unknown) {
  const raw = String(text || "").toLowerCase();
  if (!raw)
    return null;
  /** @type {Array<[RegExp, string]>} */
  const table: Array<[RegExp, string]> = [
    // 杯赛：协会联赛须在「欧洲联赛」之前
    [/\b(ucl|champions\s+league)\b|欧洲冠军联赛|欧冠/u, "ucl"],
    [/\b(col|conference\s+league)\b|欧洲协会联赛|欧协联|欧协资/u, "uecl"],
    [/\b(uel|europa\s+league)\b|欧洲联赛|欧罗巴联赛|欧联资|(?<![\p{L}\p{N}_])欧联(?![\p{L}\p{N}_])/u, "uel"],
    // 五大 + 中超/美职（第一批）
    [/\b(epl|premier\s+league)\b|英格兰超级联赛|(?<![\p{L}\p{N}_])英超(?![\p{L}\p{N}_])/u, "epl"],
    [/\b(lal|la\s*liga|laliga)\b|西班牙甲级联赛|(?<![\p{L}\p{N}_])西甲(?![\p{L}\p{N}_])/u, "lal"],
    [/\b(bun|bundesliga)\b|德国甲级联赛|(?<![\p{L}\p{N}_])德甲(?![\p{L}\p{N}_])/u, "bun"],
    [/\b(fl1|ligue\s*1)\b|法国甲级联赛|(?<![\p{L}\p{N}_])法甲(?![\p{L}\p{N}_])/u, "fl1"],
    [/\b(sea|serie\s*a)\b|意大利甲级联赛|(?<![\p{L}\p{N}_])意甲(?![\p{L}\p{N}_])/u, "sea"],
    [/\b(csl|chinese\s+super\s+league)\b|中国超级联赛|(?<![\p{L}\p{N}_])chi(?![\p{L}\p{N}_])|中超/u, "chi"],
    [/\bmls\b|美国职业大联盟|美职联/u, "mls"],
    // 其余已有 catalog 竞赛
    [/\b(ere|eredivisie)\b|荷兰甲级联赛|荷甲/u, "ere"],
    [/\b(por|primeira\s+liga|liga\s+portugal)\b|葡萄牙超级联赛|葡超/u, "por"],
    [/\b(mex|liga\s*mx)\b|墨西哥超级联赛|墨超/u, "mex"],
    [/\b(bra|brasileir)/u, "bra"],
    [/\b(arg|primera(?:\s+divisi[oó]n)?|argentina)\b|阿根廷职业联赛|阿甲/u, "arg"],
    [/\bcopa\s+am[eé]rica\b|\bamerica'?s?\s+cup\b|美洲杯/u, "copa"],
    [/\b(jap|j-?league|j1)\b|日本j1联赛|日职/u, "jap"],
    [/\b(chi2|china\s+league\s+one)\b|中甲/u, "chi2"],
    [/\b(afc)\b|亚足联/u, "afc"],
    [/\b(caf)\b|非足联/u, "caf"],
    // 宽分类：仅精确短码，禁止裸 uefa 全文（避免友谊赛/杂项误标欧足联）
    [/(?<![\p{L}\p{N}_])uef(?![\p{L}\p{N}_])/u, "uef"],
    [/\b(fif|fifa|world\s+cup)\b|国际足联|世界杯/u, "fif"],
  ];
  for (const [re, code] of table) {
    if (re.test(raw))
      return code;
  }
  const allow = new Set(FOOTBALL_LEAGUE_CODES);
  const token = raw.trim();
  if (allow.has(token) && token !== UNKNOWN_FOOTBALL_GAME)
    return token;
  const fromPm = mapPmFootballSportToGame(token);
  if (fromPm)
    return fromPm;
  return null;
}
