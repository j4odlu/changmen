interface BuilderOrderTitle {
  Title?: unknown;
  title?: unknown;
}

export interface BuilderDashboardOrderRow {
  order_id?: unknown;
  user_id?: unknown;
  user_name?: unknown;
  player_id?: unknown;
  player_name?: unknown;
  status?: unknown;
  bet_money?: unknown;
  money?: unknown;
  odds?: unknown;
  fill_price?: unknown;
  game?: unknown;
  pm_side?: unknown;
  match?: unknown;
  bet?: unknown;
  item?: unknown;
  create_at?: unknown;
  update_at?: unknown;
  raw?: unknown;
}

interface BuilderDashboardOrderPayload {
  game?: unknown;
  pmFillPrice?: unknown;
  pmSide?: unknown;
  pmShares?: unknown;
  pmStakeUsdc?: unknown;
  pmSellState?: unknown;
  pmAttributedSellShares?: unknown;
  pmBuyOrderId?: unknown;
  pmLastSellOrderId?: unknown;
  pmSellProceeds?: unknown;
  pmMatchResult?: unknown;
  positionEvents?: { sells?: unknown } | null;
}

interface BuilderOrderSellEventRaw {
  id?: unknown;
  at?: unknown;
  shares?: unknown;
  price?: unknown;
  proceeds?: unknown;
  pnl?: unknown;
  origin?: unknown;
}

export interface BuilderOrderSellEvent {
  id: string;
  at?: number;
  shares?: number;
  price?: number;
  proceeds?: number;
  pnl?: number;
  origin?: "changmen" | "external";
}

export interface BuilderDashboardOrder {
  orderId: unknown;
  userId: unknown;
  userName: unknown;
  playerId: unknown;
  playerName: unknown;
  status: unknown;
  betMoney: number;
  profit: number;
  odds: number;
  price: number;
  game: string;
  pmSide: string;
  pmShares: number;
  pmStakeUsdc: number;
  pmSellState: "" | "open" | "partial" | "closed" | "settled";
  pmAttributedSellShares: number;
  pmBuyOrderId: string;
  pmLastSellOrderId: string;
  pmSellProceeds: number;
  positionEvents: { sells: BuilderOrderSellEvent[] } | undefined;
  pmMatchResult: "" | "win" | "lose" | "equal_split" | "split";
  matchTitle: string;
  betTitle: string;
  item: string;
  createAt: number;
  updateAt: number;
}

function parseOrderTextField(raw: unknown): string {
  if (raw == null)
    return "";
  if (typeof raw === "object" && !Array.isArray(raw))
    return String((raw as BuilderOrderTitle).Title || (raw as BuilderOrderTitle).title || "").trim();
  const s = String(raw).trim();
  if (!s)
    return "";
  if (s.startsWith("{")) {
    try {
      const o = JSON.parse(s) as BuilderOrderTitle | null;
      return String(o?.Title || o?.title || s).trim();
    }
    catch { /* plain text */ }
  }
  return s;
}

function resolveOrderGame(row: BuilderDashboardOrderRow, matchTitle: string): string {
  const fromCol = String(row.game || "").trim();
  if (fromCol)
    return fromCol;
  const raw = row.raw && typeof row.raw === "object" && !Array.isArray(row.raw) ? row.raw as BuilderDashboardOrderPayload : {};
  const fromRaw = String(raw.game || "").trim();
  if (fromRaw)
    return fromRaw;
  // 卖单 raw.game 常空：从 "Counter-Strike: Team vs …" 抽前缀
  const m = String(matchTitle || "").match(/^([^:：]{2,40})\s*[:：]/);
  return m ? m[1].trim() : "";
}

export function mapChangmenOrder(row: BuilderDashboardOrderRow): BuilderDashboardOrder {
  const raw = row.raw && typeof row.raw === "object" && !Array.isArray(row.raw) ? row.raw as BuilderDashboardOrderPayload : {};
  const matchTitle = parseOrderTextField(row.match);
  const betTitle = parseOrderTextField(row.bet);
  const fillPrice = Number(row.fill_price ?? raw.pmFillPrice);
  const sellState = String(raw.pmSellState || "").trim();
  return {
    orderId: row.order_id,
    userId: row.user_id,
    userName: row.user_name || "",
    playerId: row.player_id,
    playerName: row.player_name || "",
    status: row.status,
    betMoney: Number(row.bet_money) || 0,
    profit: Number(row.money) || 0,
    odds: Number(row.odds) || 0,
    price: Number.isFinite(fillPrice) && fillPrice > 0 ? fillPrice : 0,
    game: resolveOrderGame(row, matchTitle),
    pmSide: String(row.pm_side || raw.pmSide || "").trim(),
    pmShares: Number(raw.pmShares) || 0,
    pmStakeUsdc: Number(raw.pmStakeUsdc) || 0,
    pmSellState: sellState === "open"
      || sellState === "partial"
      || sellState === "closed"
      || sellState === "settled"
      ? sellState
      : "",
    pmAttributedSellShares: Number(raw.pmAttributedSellShares) || 0,
    pmBuyOrderId: String(raw.pmBuyOrderId || "").trim(),
    pmLastSellOrderId: String(raw.pmLastSellOrderId || "").trim(),
    pmSellProceeds: (() => {
      const n = Number(raw.pmSellProceeds);
      return Number.isFinite(n) && n > 0 ? n : 0;
    })(),
    positionEvents: (() => {
      const pe = raw.positionEvents;
      if (!pe || typeof pe !== "object" || Array.isArray(pe))
        return undefined;
      const sells: (BuilderOrderSellEventRaw | null | undefined)[] = Array.isArray(pe.sells) ? pe.sells : [];
      const cleaned = sells.map((ev) => {
        if (!ev || typeof ev !== "object")
          return null;
        const id = String(ev.id || "").trim();
        if (!id)
          return null;
        const out: BuilderOrderSellEvent = { id };
        if (ev.at != null)
          out.at = Number(ev.at) || 0;
        if (ev.shares != null)
          out.shares = Number(ev.shares);
        if (ev.price != null)
          out.price = Number(ev.price);
        if (ev.proceeds != null)
          out.proceeds = Number(ev.proceeds);
        if (ev.pnl != null)
          out.pnl = Number(ev.pnl);
        const origin = String(ev.origin || "").toLowerCase();
        if (origin === "changmen" || origin === "external")
          out.origin = origin;
        return out;
      }).filter(Boolean) as BuilderOrderSellEvent[];
      return cleaned.length ? { sells: cleaned } : undefined;
    })(),
    pmMatchResult: (() => {
      const m = String(raw.pmMatchResult || "").trim().toLowerCase();
      return m === "win" || m === "lose" || m === "equal_split" || m === "split" ? m : "";
    })(),
    matchTitle,
    betTitle,
    item: String(row.item || "").trim(),
    createAt: Number(row.create_at) || 0,
    updateAt: Number(row.update_at) || Number(row.create_at) || 0,
  };
}
