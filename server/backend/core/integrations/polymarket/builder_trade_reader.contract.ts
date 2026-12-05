import { describeBuilderTradesFetchError, fetchAllBuilderTrades, fetchBuilderTradesPage } from "./builder_trade_reader.ts";
import type { BuilderTradesPage, BuilderTradesResult } from "./builder_trade_reader.ts";

const error: string = describeBuilderTradesFetchError({ cause: { code: "opaque" } });
const page: Promise<BuilderTradesPage> = fetchBuilderTradesPage({ builderCode: "0x123", afterSec: "42.9", beforeSec: null, market: "raw market", nextCursor: null });
const result: Promise<BuilderTradesResult> = fetchAllBuilderTrades({ maxPages: "1.5", maxTrades: false });
async function checkResult(): Promise<void> {
  const value = await result;
  const count: number = value.summary.tradeCount;
  const cursor: string | null = value.nextCursor;
  const milliseconds: number | null = value.trades[0]!.matchTime;
  // @ts-expect-error nullable cursor remains nullable
  const alwaysCursor: string = value.nextCursor;
  // @ts-expect-error normalized amounts remain numbers
  const textAmount: string = value.trades[0]!.sizeUsdc;
  void [count, cursor, milliseconds, alwaysCursor, textAmount];
}
// @ts-expect-error reads remain asynchronous
const synchronous: BuilderTradesResult = fetchAllBuilderTrades();
// @ts-expect-error HTTP query cursor uses the existing string protocol
fetchBuilderTradesPage({ nextCursor: 47 });
// @ts-expect-error error formatter is synchronous
const pendingError: Promise<string> = describeBuilderTradesFetchError(null);
// @ts-expect-error raw data requires narrowing before array operations
page.then(value => value.data.map(String));
void [error, page, result, checkResult, synchronous, pendingError];
