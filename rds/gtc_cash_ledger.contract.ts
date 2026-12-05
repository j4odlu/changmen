import { gtcOrderLedger, gtcSellRowEvent, mergeGtcSellEvents, type GtcLedgerOrder } from "./rds/orderModes/gtc/pm_gtc_ledger.js";
const order: GtcLedgerOrder = { bet_money: "33.915", raw: { pmGtcExecutionId: "synthetic", pmGtcBuyShares: "10", pmGtcBuyCost: "5.1" } };
const money: number | undefined = gtcOrderLedger(order)?.money;
const proceeds: number | undefined = gtcSellRowEvent(order)?.proceeds;
const events = mergeGtcSellEvents({ positionEvents: { sells: [{ id: "one", shares: "1", proceeds: 2 }] } });
const rawShares: unknown = events?.sells[0]?.shares;
void [money, proceeds, rawShares];
// @ts-expect-error normalized cash is numeric
const badMoney: string = gtcOrderLedger(order)?.money;
// @ts-expect-error stored event shares retain unknown wire types
const badShares: number = events?.sells[0]?.shares;
// @ts-expect-error the order must expose ledger fields
gtcOrderLedger(123);
// @ts-expect-error position event collections must be arrays
mergeGtcSellEvents({ positionEvents: { sells: {} } });
void [badMoney, badShares];
