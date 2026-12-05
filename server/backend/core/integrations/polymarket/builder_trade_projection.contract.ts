import { amountToNumber, normalizeBuilderTrade, summarizeBuilderTrades } from "./builder_trade_projection.ts";
import type { BuilderTradeRow, BuilderTradeSummary } from "./builder_trade_projection.ts";

const amount: number = amountToNumber({ value: "opaque wire value" });
const row: BuilderTradeRow = normalizeBuilderTrade({ size: "10000", matchTime: null, side: "custom-side" });
const empty: BuilderTradeRow = normalizeBuilderTrade(null);
const rows: readonly BuilderTradeRow[] = [row, empty];
const summary: BuilderTradeSummary = summarizeBuilderTrades(rows);
const unknownWireSummary: BuilderTradeSummary = summarizeBuilderTrades([{ side: false, sizeUsdc: "1e3", feeUsdc: null }]);
const iso: string | null = row.matchTimeIso;
const milliseconds: number | null = row.matchTime;
// @ts-expect-error normalized decimals are numbers
const amountText: string = amountToNumber("1");
// @ts-expect-error timestamps retain the null branch
const alwaysIso: string = row.matchTimeIso;
// @ts-expect-error normalization is synchronous
const pending: Promise<BuilderTradeRow> = normalizeBuilderTrade({});
// @ts-expect-error summary requires a sequence
summarizeBuilderTrades();
// @ts-expect-error malformed wire rows are not silently skipped by summary
summarizeBuilderTrades([null]);
// @ts-expect-error summary totals are numeric
const volumeText: string = summary.volumeUsdc;
void [amount, row, empty, summary, unknownWireSummary, iso, milliseconds, amountText, alwaysIso, pending, volumeText];
