import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as bet from "./order_changmen_bet.js";
const at = 1_792_680_000_123;
const order = { order_id: "synthetic-1", provider: "PB", create_at: at, match: "A vs B", bet_money: 60, odds: 1.95 };
const log = (data, extra = {}) => ({ title: "[PB] 下注 => true", create_at: at, data, ...extra });
describe("bet log attribution migration boundaries", () => {
  it("returns raw objects by reference and preserves parsed primitives", () => {
    const raw = { options: { type: "PB" } };
    assert.equal(bet.parseBetLogData(raw), raw);
    for (const [input, expected] of [["false", false], ["0", 0], ['"x"', "x"], ["null", null], ["bad", null], ["", null]]) assert.equal(bet.parseBetLogData(input), expected);
  });
  it("catches string conversion errors only inside parsing", () => {
    const marker = new Error("raw"); const raw = { [Symbol.toPrimitive]() { throw marker; } };
    assert.equal(bet.parseBetLogData(raw), raw);
    assert.throws(() => bet.isSuccessBetLogTitle(raw), error => error === marker);
    assert.equal(bet.parseBetLogData(Symbol("invalid JSON")), null);
  });
  it.each([-bet.BET_LOG_BEFORE_MS, bet.BET_LOG_AFTER_MS])("includes exact time boundary %s", delta => {
    assert.equal(bet.matchChangmenBetFromLogs(order, [log({}, { create_at: at + delta })]), true);
    assert.equal(bet.matchChangmenBetFromLogs(order, [log({}, { create_at: at + delta + (delta < 0 ? -1 : 1) })]), false);
  });
  it("keeps exact order identity ahead of money and odds mismatches", () => {
    const parsed = { result: { orderId: order.order_id }, options: { betMoney: 999, odds: 9 } };
    assert.equal(bet.matchChangmenBetFromLogs(order, [log(parsed)]), true);
    assert.equal(bet.matchChangmenBetFromLogs(order, [log(parsed, { title: "[OB] 下注 => true" })]), false);
  });
  it("retains weak provider fallback when an explicit order ID differs", () => {
    assert.equal(bet.matchChangmenBetFromLogs(order, [log({ result: { orderId: "other" }, options: { betMoney: 60, odds: 1.95 } })]), true);
    assert.equal(bet.matchChangmenBetFromLogs(order, [log({ result: { orderId: "other" }, options: { betMoney: 61, odds: 1.95 } })]), false);
  });
  it("keeps rounding and null numeric coercion", () => {
    assert.equal(bet.betLogMatchesOrder({ options: { betMoney: 60.49, odds: 1.9504 } }, order), true);
    assert.equal(bet.betLogMatchesOrder({ options: { betMoney: 60.5 } }, order), false);
    assert.equal(bet.betLogMatchesOrder({ options: { betMoney: null } }, order), true);
    assert.equal(bet.betLogMatchesOrder({ options: { betMoney: null, bet_money: null } }, order), false);
    assert.equal(bet.betLogMatchesOrder({ options: { betMoney: "bad", odds: Infinity } }, order), true);
  });
  it("retains direct options precedence and nested request fallback", () => {
    assert.equal(bet.betLogMatchesOrder({ options: {}, result: { request: { options: { betMoney: 999 } } } }, order), true);
    assert.equal(bet.betLogMatchesOrder({ options: null, result: { request: { options: { betMoney: 999 } } } }, order), false);
    assert.equal(bet.checkLogMatchesOrder({ result: { request: { options: {} } } }, order), false);
  });
  it("retains provider extraction order and nullish order ID aliases", () => {
    const parsed = { result: { provider: "OB", orderId: "", order_id: "secondary" }, options: { type: "RAY" } };
    assert.equal(bet.extractBetLogProvider("[ PB ] 下注 => true", parsed), "PB");
    assert.equal(bet.extractBetLogProvider("no bracket", parsed), "OB");
    assert.equal(bet.extractBetLogOrderId(parsed), "");
    assert.equal(bet.extractBetLogOrderId({ result: { orderId: null, order_id: 0 } }), "0");
  });
  it("keeps strict precheck match text and normalized provider", () => {
    const parsed = { options: { type: " pb ", match: " A vs B ", betMoney: 60, odds: 1.95 } };
    assert.equal(bet.checkLogMatchesOrder(parsed, order), true);
    assert.equal(bet.checkLogMatchesOrder({ options: { ...parsed.options, match: "B vs A" } }, order), false);
    assert.equal(bet.checkLogMatchesOrder(null, order), false);
    assert.equal(bet.betLogMatchesOrder(null, order), true);
  });
  it("preserves zero option fallback and nonzero custom windows", () => {
    const row = log({}, { create_at: at - 2 });
    assert.equal(bet.matchChangmenBetFromLogs(order, [row], { beforeMs: 0, afterMs: 0 }), true);
    assert.equal(bet.matchChangmenBetFromLogs(order, [row], { beforeMs: 1, afterMs: 1 }), false);
    assert.equal(bet.matchChangmenBetFromLogs({ ...order, create_at: 0, createAt: at }, [row]), false);
  });
  it("keeps batch window coercion and filters only nonpositive timestamps", () => {
    assert.equal(bet.betLogWindowForOrders([]), null);
    assert.deepEqual(bet.betLogWindowForOrders([{ create_at: "20" }, { createAt: 10 }, { create_at: 0, createAt: 100 }, { create_at: -1 }], { beforeMs: 2, afterMs: 3 }), { fromMs: 8, toMs: 23 });
    assert.deepEqual(bet.betLogWindowForOrders([{ create_at: Infinity }]), { fromMs: Infinity, toMs: Infinity });
  });
  it("keeps successful exact match short circuit without visiting later rows", () => {
    const rows = [log({ result: { orderId: order.order_id } }), { get create_at() { throw Error("later row"); } }];
    assert.equal(bet.matchChangmenBetFromLogs(order, rows), true);
    const marker = Error("getter");
    assert.throws(() => bet.matchChangmenBetFromLogs(order, [{ get create_at() { throw marker; } }]), error => error === marker);
  });
  it("retains legacy SQL helper text without applying a new list filter", () => {
    assert.equal(bet.orderChangmenBetSqlAnd(" user_id = $1 "), "user_id = $1 AND changmen_bet = true");
    assert.equal(bet.orderChangmenBetSqlAnd(0), "changmen_bet = true");
  });
});
