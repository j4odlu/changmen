import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ links: vi.fn(), parents: vi.fn(), children: vi.fn() }));
vi.mock("@changmen/db", async () => ({
  ...await import("@changmen/db/order_link_filter.js"),
  fetchOrdersByLinks: db.links, fetchOrdersByUserOrderIds: db.parents,
  fetchPredictionSellsByBuyOrderIds: db.children,
}));
import { alignRawPredictionSellLinksToBuys as align, mergePredictionBuySellSiblings as merge, enrichOrdersBelongingToDate as enrich, findOrderRowById as find, resolveSaveOrderLink as resolve } from "./link.js";
import { toDateKey } from "./date_key.js";
const at = new Date(2026, 9, 20, 12).getTime();
const buy = (fields = {}) => ({ user_id: "u", order_id: "Buy", provider: "Polymarket", link: 7, create_at: at, raw: { pmSide: "buy" }, ...fields });
const sell = (fields = {}) => ({ user_id: "u", order_id: "Sell", provider: "Polymarket", link: 8, create_at: at + 86400000, raw: { pmSide: "sell", pmBuyOrderId: "Buy" }, ...fields });
beforeEach(() => { db.links.mockReset().mockResolvedValue([]); db.parents.mockReset().mockResolvedValue([]); db.children.mockReset().mockResolvedValue([]); });

describe("order link merge and booking boundaries", () => {
  it("normalizes zero-link buys using creation time and clones only rows requiring a link change", () => {
    const first = Object.freeze(buy({ link: 0 })), second = Object.freeze(sell({ link: at })), other = Object.freeze({ provider: "OB", link: 0 });
    const input = Object.freeze([first, second, other]), result = align(input);
    expect(result).not.toBe(input);
    expect(result[0]).toEqual({ ...first, link: at });
    expect(result[0]).not.toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(other);
    expect(first.link).toBe(0);
  });

  it("uses the last matching lowercase buy ID and retains unmatched rows", () => {
    const first = buy(), last = buy({ order_id: " buy ", link: -9 }), child = sell(), unmatched = sell({ raw: { pmSide: "sell", pmBuyOrderId: "missing" } });
    const result = align([first, last, child, unmatched]);
    expect(result[2]).toEqual({ ...child, link: -9 });
    expect(result[3]).toBe(unmatched);
    expect(align([buy({ link: Infinity }), sell()])[1].link).toBe(Infinity);
  });

  it("returns an empty merge without database reads and reads opts before the empty-seed shortcut", async () => {
    const trace = [];
    expect(await merge([], { get userId() { trace.push("userId"); return " u "; } })).toEqual([]);
    expect(trace).toEqual(["userId"]);
    expect(db.links).not.toHaveBeenCalled();
    expect(db.parents).not.toHaveBeenCalled();
    expect(db.children).not.toHaveBeenCalled();
    await expect(merge([], null)).rejects.toThrow(TypeError);
  });

  it("keeps duplicate missing-parent IDs and starts parent and child reads before awaiting either", async () => {
    const trace = [], release = [];
    db.parents.mockImplementation((...args) => { trace.push(["parents", ...args]); return new Promise(resolve => release.push(() => resolve([]))); });
    db.children.mockImplementation((...args) => { trace.push(["children", ...args]); return new Promise(resolve => release.push(() => resolve([]))); });
    const parent = buy({ link: 0 }), child = sell({ link: 0, raw: { pmSide: "sell", pmBuyOrderId: "missing" } });
    const pending = merge([parent, child, { ...child, order_id: "Sell2" }], { userId: " u ", userIds: ["ignored"] });
    expect(trace).toEqual([["parents", "u", ["missing", "missing"]], ["children", "u", ["Buy"]]]);
    for (const done of release) done();
    await pending;
  });

  it("dedupes numeric links while retaining negative and infinite link values sent to the DB boundary", async () => {
    await merge([buy({ provider: "OB", link: "7" }), buy({ provider: "OB", order_id: "other", link: 7 }), buy({ provider: "OB", order_id: "negative", link: -7 }), buy({ provider: "OB", order_id: "infinite", link: Infinity })], { userId: "u" });
    expect(db.links).toHaveBeenCalledTimes(1);
    expect(db.links).toHaveBeenCalledWith("u", [7, -7, Infinity]);
  });

  it("merges link siblings, parents and children then makes exactly one extra new-link query", async () => {
    const child = Object.freeze(sell()), parent = Object.freeze(buy({ link: 17 })), mate = Object.freeze({ user_id: "u", order_id: "mate", provider: "OB", link: 17, create_at: at - 1 });
    db.parents.mockResolvedValue([parent]);
    db.links.mockResolvedValueOnce([]).mockResolvedValueOnce([mate]);
    const result = await merge([child], { userId: "u" });
    expect(db.links.mock.calls).toEqual([["u", [8]], ["u", [17]]]);
    expect(db.parents).toHaveBeenCalledWith("u", ["Buy"]);
    expect(db.children).not.toHaveBeenCalled();
    expect(result.map(row => row.order_id)).toEqual(["Sell", "Buy", "mate"]);
    expect(result[0].link).toBe(17);
    expect(result[1]).toBe(parent);
    expect(child.link).toBe(8);
  });

  it("keeps the original last-row replacement and stable sorting for duplicate order IDs", async () => {
    const original = Object.freeze(buy({ order_id: "X", provider: "OB", create_at: at })), replacement = Object.freeze({ ...original, order_id: " x ", marker: true });
    db.links.mockResolvedValue([replacement, { ...original, order_id: "Y" }]);
    const result = await merge([original], { userId: "u" });
    expect(result.map(row => row.order_id)).toEqual([" x ", "Y"]);
    expect(result[0]).toBe(replacement);
  });

  it("does not fetch a parent already present with case or surrounding whitespace differences", async () => {
    await merge([buy({ order_id: " buy ", link: 0 }), sell({ link: 0 })], { userId: "u" });
    expect(db.parents).not.toHaveBeenCalled();
    expect(db.children).toHaveBeenCalledWith("u", ["buy"]);
  });

  it("isolates multiple users before buy ID alignment and leaves missing-user rows outside DB reads", async () => {
    const first = buy({ user_id: " a ", link: 11 }), second = buy({ user_id: "b", link: 22 }), orphan = Object.freeze({ order_id: "orphan", provider: "OB", link: 9, create_at: at + 2 });
    const result = await merge([first, sell({ user_id: "a", order_id: "sa" }), second, sell({ user_id: "b", order_id: "sb" }), orphan]);
    expect(result.find(row => row.order_id === "sa").link).toBe(11);
    expect(result.find(row => row.order_id === "sb").link).toBe(22);
    expect(result).toContain(orphan);
    expect(db.links.mock.calls.map(args => args[0])).toEqual(["a", "b"]);
    expect(db.children.mock.calls.map(args => args[0])).toEqual(["a", "b"]);
  });

  it("propagates DB failures and still starts the parallel child read when the parent promise rejects", async () => {
    const failure = Error("parents unavailable");
    db.parents.mockRejectedValue(failure);
    await expect(merge([buy({ link: 0 }), sell({ link: 0, raw: { pmSide: "sell", pmBuyOrderId: "missing" } })], { userId: "u" })).rejects.toBe(failure);
    expect(db.children).toHaveBeenCalledOnce();
    db.links.mockRejectedValue(failure);
    await expect(merge([buy()], { userId: "u" })).rejects.toBe(failure);
  });

  it("books a cross-day sell together with its parent on the original buy day", async () => {
    const parent = buy({ link: at }), child = sell({ link: at + 86400000 });
    db.parents.mockResolvedValue([parent]);
    expect((await enrich([child], toDateKey(at), { userId: "u" })).map(row => row.order_id)).toEqual(["Sell", "Buy"]);
    expect(await enrich([child], toDateKey(at + 86400000), { userId: "u" })).toEqual([]);
  });

  it("looks up exact map keys before lowercase scan, without trimming stored map keys", () => {
    const first = { marker: "first" }, exact = { marker: "exact" };
    expect(find(new Map([["x", first], ["X", exact]]), " X ")).toBe(exact);
    expect(find(new Map([["x", first], ["X", undefined]]), "X")).toBeUndefined();
    expect(find(new Map([[" X ", first]]), "x")).toBeUndefined();
    expect(find(null, " ")).toBeUndefined();
    expect(() => find(null, "x")).toThrow(TypeError);
  });

  it("gives parent and batch-assigned links priority over the sell's confirmed own link", () => {
    const input = { pmSide: "sell", pmBuyOrderId: "buy", link: 77 }, existing = new Map([["sell", { link: -at }], ["BUY", { link: -9 }]]);
    expect(resolve(input, {}, "sell", at, new Map(), existing, new Map(), "Polymarket")).toBe(-9);
    existing.set("BUY", { link: 0 });
    expect(resolve(input, {}, "sell", at, new Map(), existing, new Map([["Buy", "12"]]), "Polymarket")).toBe(12);
    expect(resolve(input, {}, "sell", at, new Map(), existing, new Map(), "Polymarket")).toBe(77);
  });

  it("keeps a confirmed own link before incoming aliases and lets an existing zero row mask the link map", () => {
    expect(resolve({ link: 123 }, {}, "order", at, new Map(), new Map([["ORDER", { link: -at }]]), new Map(), "OB")).toBe(-at);
    expect(resolve({}, {}, "order", at, new Map([["order", 99]]), new Map([["ORDER", { link: 0 }]]), new Map(), "OB")).toBe(at - 1);
  });

  it("retains nullish alias precedence and falls back to a bound placeholder or backend bind", () => {
    const existing = new Map([["order", { link: 7 }]]);
    expect(resolve({ link: 0, Link: 99 }, {}, "order", at, new Map(), existing, new Map(), "OB")).toBe(7);
    expect(resolve({ link: null, Link: 99 }, {}, "order", at, new Map(), existing, new Map(), "OB")).toBe(99);
    expect(resolve({ LinkID: -5 }, {}, "order", at, new Map(), new Map(), new Map(), "OB")).toBe(-5);
    expect(resolve({}, {}, "order", at, new Map(), new Map(), new Map(), "OB")).toBe(at - 1);
  });

  it("preserves source snapshots, early returns and coercion failures", () => {
    const frozen = Object.freeze(buy({ link: 0 }));
    expect(align(Object.freeze([frozen]))[0].link).toBe(at);
    expect(frozen.link).toBe(0);
    expect(align(null)).toEqual([]);
    const failure = Error("link coercion");
    expect(() => align([buy({ link: { valueOf() { throw failure; } } })])).toThrow(failure);
    expect(() => resolve(null, {}, "order", at, new Map(), new Map(), new Map(), "OB")).toThrow(TypeError);
  });
});
