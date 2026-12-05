// Stable diagnostic entry; the paused sports converter stays unchanged here.
export * from "./lookup_payload_projection.ts";


export function footballOrderToLogOrderRow(row) {
  if (!row)
    return null;
  return {
    order_id: row.venue_order_id,
    link: 0,
    provider: row.venue || "OB",
    player_id: row.player_id,
    match: [row.home, row.away].filter(Boolean).join(" vs "),
    bet: row.market_label,
    item: row.side_label,
    odds: row.odds,
    bet_money: row.stake,
    money: row.profit,
    status: row.status,
    create_at: row.placed_at,
    raw: {
      domain: "sports",
      sport: "football",
      source: "football_orders",
      podClientId: row.client_id,
    },
  };
}
