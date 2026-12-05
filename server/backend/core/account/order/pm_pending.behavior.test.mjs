import { describe, expect, it } from "vitest";
import { preparePmPendingOrderSave as prepare } from "./pm_pending.js";

const condition = "0x" + "a".repeat(64);
const submission = Object.freeze({ orderId: "order", accountId: 317, makerAmount: "10000000", stakeUsdc: 10, submittedAt: 1790697330729 });
function previous(raw = {}, extra = {}) {
  return { provider: "Polymarket", order_id: "order", status: "Pending", raw: { pmSubmission: submission, ...raw }, ...extra };
}
function run(incoming, prev = previous()) {
  return prepare(prev, incoming, 317, "Polymarket");
}

describe("PM pending order merge boundaries", () => {
  it("returns the original input without accessing it for any nonexact provider", () => {
    const poison = new Proxy({}, { get() { throw Error("must not read"); } });
    for (const provider of [undefined, null, "RAY", "polymarket", " Polymarket ", { toString() { throw Error("must not coerce"); } }]) {
      expect(prepare(poison, poison, poison, provider)).toBe(poison);
      expect(prepare(poison, null, poison, provider)).toBe(null);
    }
  });

  it("returns the incoming object by reference when no valid submission is available", () => {
    const incoming = Object.freeze({ orderId: "order", status: "none", odds: 0, extra: { retained: true } });
    for (const raw of [undefined, null, false, {}, { pmSubmission: { ...submission, accountId: 318 } }]) {
      expect(run(incoming, { raw })).toBe(incoming);
    }
  });

  it("reconstructs a pending submission and removes intent fields without mutating the source", () => {
    const incoming = Object.freeze({ orderId: "order", status: "PENDING", pmSubmission: Object.freeze({ ...submission, secret: "discard" }),
      pmShares: 99, pmFillPrice: 0.5, pmStakeUsdc: 99, pmFeeUsdc: 1, pmSellState: "open", money: 99, reward: 99, betMoney: 99 });
    const result = run(incoming, null);
    expect(result).toMatchObject({ money: 0, reward: 0, betMoney: 66.5, pmSubmission: submission });
    expect(result).not.toBe(incoming);
    expect(result.pmSubmission).not.toBe(incoming.pmSubmission);
    expect(result.pmSubmission).not.toHaveProperty("secret");
    for (const field of ["pmShares", "pmFillPrice", "pmStakeUsdc", "pmFeeUsdc", "pmSellState"]) expect(result).not.toHaveProperty(field);
    expect(incoming.pmShares).toBe(99);
  });

  it("checks incoming submission identity before ignoring a stale pending update", () => {
    const final = previous({}, { status: "Win" });
    expect(() => run({ orderId: "order", status: "pending", pmSubmission: { ...submission, accountId: 318 } }, final)).toThrow("身份不一致");
    expect(run({ orderId: "order", status: "pending", pmSubmission: submission }, final)).toBe(null);
    expect(run({ orderId: "order", status: "pending", pmSubmission: null }, final)).toBe(null);
  });

  it("uses truthy order-id fallback without trimming and Number coercion for player identity", () => {
    expect(prepare(previous(), { orderId: "", status: "reject" }, "317", "Polymarket").pmSubmission).toEqual(submission);
    const spaced = Object.freeze({ orderId: " order ", status: "reject" });
    expect(run(spaced)).toBe(spaced);
    expect(prepare(previous(), { orderId: "order", status: "reject" }, 318, "Polymarket")).toEqual({ orderId: "order", status: "reject" });
  });

  it("blocks reject and return regressions after fills without trimming statuses", () => {
    const filled = previous({ pmShares: "2" }, { status: "None" });
    for (const status of ["reject", "RETURN", "ReJeCt"]) expect(run({ orderId: "order", status }, filled)).toBe(null);
    expect(run({ orderId: "order", status: " reject " }, filled).status).toBe(" reject ");
    expect(run({ orderId: "order", status: "reject" }, previous({ pmShares: Infinity }))).toBe(null);
  });

  it("removes reject metadata only when nonpending positive fill evidence arrives", () => {
    const prev = previous({ pmRejectReason: "unfilled", pmRejectMoneyFixedAt: 123 });
    const filled = run({ orderId: "order", status: "none", pmShares: 2 }, prev);
    expect(filled).not.toHaveProperty("pmRejectReason");
    expect(filled).not.toHaveProperty("pmRejectMoneyFixedAt");
    expect(run({ orderId: "order", status: "reject", pmShares: 0 }, prev).pmRejectReason).toBe("unfilled");
    expect(run({ orderId: "order", status: "pending", pmShares: 2 }, prev).pmRejectReason).toBe("unfilled");
  });

  it("keeps pending and rejected rows from becoming positions without positive shares", () => {
    for (const status of ["Pending", "Reject", "RETURN"]) {
      const prev = previous({}, { status });
      for (const pmShares of [undefined, 0, -1, NaN, "bad"]) expect(run({ orderId: "order", status: "none", pmShares }, prev)).toBe(null);
      expect(run({ orderId: "order", status: "none", pmShares: "0.1" }, prev).pmShares).toBe("0.1");
    }
    expect(run({ orderId: "order", status: "none" }, previous({}, { status: " Reject " }))).not.toBe(null);
  });

  it("uses raw truthy label precedence then row fallback without forcing string values", () => {
    const marker = Object.freeze({ toString: () => "name" });
    const result = run({ orderId: "order", status: "reject", match: "new", item: "new", game: "new", bet: "new" }, previous({ match: " ", item: 0, game: marker, bet: "old" }, { item: "row item", match: "row match" }));
    expect(result.match).toBe("new");
    expect(result.item).toBe("row item");
    expect(result.game).toBe(marker);
    expect(result.bet).toBe("old");
  });

  it("allows only exact native labels with the same nonempty condition and strict token identity", () => {
    const prev = previous({ bet: "[地图3] 获胜", pmConditionId: condition, pmTokenId: "token" });
    for (const bet of ["全场", "地图1", "地图12"]) expect(run({ orderId: "order", status: "reject", bet, pmConditionId: condition.toUpperCase(), pmTokenId: "token" }, prev).bet).toBe(bet);
    for (const bet of [" 全场", "地图0", "地图01", "[地图3] 获胜", "盘口待核实"]) expect(run({ orderId: "order", status: "reject", bet, pmConditionId: condition, pmTokenId: "token" }, prev).bet).toBe("[地图3] 获胜");
    for (const patch of [{ pmConditionId: "other" }, { pmTokenId: " token " }, { pmTokenId: undefined }, { pmConditionId: undefined }]) {
      expect(run({ orderId: "order", status: "reject", bet: "全场", pmConditionId: condition, pmTokenId: "token", ...patch }, prev).bet).toBe("[地图3] 获胜");
    }
  });

  it("preserves positive incoming odds and retains the existing fallback coercions", () => {
    expect(run({ orderId: "order", status: "reject", odds: "2.5" }).odds).toBe("2.5");
    expect(run({ orderId: "order", status: "reject", odds: 0 }, previous({ odds: 3 }, { odds: "bad" })).odds).toBe(0);
    expect(run({ orderId: "order", status: "reject", odds: -1 }, previous({ odds: 3 }, { odds: 0 })).odds).toBe(3);
    expect(run({ orderId: "order", status: "reject" }, previous({ odds: 3 }, { odds: -2 })).odds).toBe(-2);
    expect(run({ orderId: "order", status: "reject" }, previous({}, { odds: Infinity })).odds).toBe(Infinity);
  });

  it("retains the previous validated snapshot when another pending snapshot is supplied", () => {
    const next = { ...submission, makerAmount: "20000000", stakeUsdc: 20 };
    const result = run({ orderId: "order", status: "pending", pmSubmission: next });
    expect(result.pmSubmission).toEqual(submission);
    expect(result.betMoney).toBe(133);
  });

  it("keeps raw status over Status via nullish precedence and provider aliases on previous rows", () => {
    const incoming = Object.freeze({ orderId: "order", status: "", Status: "pending", pmSubmission: { malformed: true } });
    expect(run(incoming, null)).toBe(incoming);
    expect(run({ orderId: "order", Status: "pending" }, previous({}, { provider: undefined, Type: "Polymarket" }))).not.toBe(null);
    expect(run({ orderId: "order", status: "pending" }, previous({}, { provider: "" }))).toBe(null);
  });

  it("preserves early return read order and propagates getters and coercion failures", () => {
    const trace = [], incoming = { get orderId() { trace.push("id"); return "order"; }, get status() { trace.push("status"); return "none"; } };
    expect(run(incoming, null)).toBe(incoming);
    expect(trace).toEqual(["id", "status"]);
    const failure = Error("player coercion");
    expect(() => prepare(previous(), incoming, { valueOf() { throw failure; } }, "Polymarket")).toThrow(failure);
    expect(() => run(null)).toThrow(TypeError);
  });

  it("does not mutate frozen snapshots and retains nested extra fields by reference", () => {
    const extra = Object.freeze({ retained: true });
    const raw = Object.freeze({ pmSubmission: submission, match: "old", extra });
    const prev = Object.freeze({ provider: "Polymarket", order_id: "order", status: "Pending", raw });
    const incoming = Object.freeze({ orderId: "order", status: "none", pmShares: 1 });
    const result = run(incoming, prev);
    expect(result.extra).toBe(extra);
    expect(result.match).toBe("old");
    expect(result).not.toBe(incoming);
    expect(result).not.toBe(raw);
    expect(raw).not.toHaveProperty("pmShares");
  });
});
