import zlib from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as odds from "./sport_ob_odds.js";

afterEach(() => { vi.restoreAllMocks(); });
const selection = (oid, ot, ov = 190000) => ({ oid, ot, ov });
const play = (hpid, ol, hv = "1.5") => ({ hpid, hl: { hv, ol } });

describe("OB sport odds compatibility", () => {
  it("rounds to three decimals and retains numeric coercions and negative zero", () => {
    expect(["1.23456", null, "bad", Infinity, -0.0001].map(odds.round3)).toEqual([1.235, 0, 0, 0, -0]);
    expect(odds.round3(1e308)).toBe(Infinity);
  });
  it("converts positive and negative Hong Kong odds without changing zero behavior", () => {
    expect(["0.81", -0.97, 0, "", null, false, true, "bad"].map(odds.hkToDecimal)).toEqual([1.81, 2.031, 0, 0, 0, 0, 2, 0]);
  });
  it("averages quarter lines and retains empty split segment coercion", () => {
    expect(["2.5/3", "-1.5/-2", "bad/2", "/2", "1/2/3", "bad", ""].map(odds.parseObHandicapLine))
      .toEqual([2.75, -1.75, 2, 1, null, null, null]);
  });
  it("returns existing objects, arrays and nested payloads by reference", () => {
    const row = { raw: true }, array = [], envelope = { data: row };
    expect(odds.decodeObSportPbPayload(row)).toBe(row);
    expect(odds.decodeObSportPbPayload(array)).toBe(array);
    expect(odds.decodeObSportPbPayload(envelope)).toBe(row);
    expect(odds.decodeObSportPbPayload({ data: null })).toEqual({ data: null });
  });
  it("decodes real gzip and plain base64 JSON including primitive payloads", () => {
    for (const value of [{ matches: [{ id: 1, name: "中文" }] }, [1, 2], false, 0, "text", null]) {
      const text = JSON.stringify(value), gzip = zlib.gzipSync(text).toString("base64"), plain = Buffer.from(text).toString("base64");
      expect(odds.decodeObSportPbPayload({ data: ` \n${gzip}\t ` })).toEqual(value);
      expect(odds.decodeObSportPbPayload({ data: plain })).toEqual(value);
    }
  });
  it("retains raw primitive envelopes and blank/nonstring data", () => {
    for (const value of [undefined, null]) expect(odds.decodeObSportPbPayload(value)).toBe(null);
    for (const value of [false, 0, "raw", { data: "  " }, { data: 0 }, { data: true }]) expect(odds.decodeObSportPbPayload(value)).toBe(value);
  });
  it("rejects malformed base64 JSON, truncated gzip and ordinary deflate", () => {
    for (const data of ["!!!", Buffer.from("not-json").toString("base64"), Buffer.from([0x1f, 0x8b, 0]).toString("base64"), zlib.deflateSync('{"a":1}').toString("base64")])
      expect(odds.decodeObSportPbPayload({ data })).toBe(null);
  });
  it("keeps inflate fallback after a gzip failure and returns null if both fail", () => {
    const failure = new Error("gzip failure");
    const gunzip = vi.spyOn(zlib, "gunzipSync").mockImplementation(() => { throw failure; });
    const inflate = vi.spyOn(zlib, "inflateSync").mockReturnValue(Buffer.from('{"fallback":true}'));
    const data = Buffer.from([0x1f, 0x8b, 1]).toString("base64");
    expect(odds.decodeObSportPbPayload({ data })).toEqual({ fallback: true });
    expect(gunzip).toHaveBeenCalledTimes(1); expect(inflate).toHaveBeenCalledWith(Buffer.from(data, "base64"));
    inflate.mockImplementation(() => { throw failure; });
    expect(odds.decodeObSportPbPayload({ data })).toBe(null);
  });
  it("preserves outcome precedence and all textual fields", () => {
    expect(odds.classifyObOutcome({ on: "home draw over" }, 0, 2)).toBe("draw");
    expect(odds.classifyObOutcome({ onb: "over home" }, 1, 2)).toBe("home");
    expect(odds.classifyObOutcome({ ots: "Under" }, 0, 2)).toBe("under");
    expect(odds.classifyObOutcome({ type: "客胜" }, 0, 2)).toBe("away");
  });
  it("uses strict numeric positional fallbacks for missing outcome labels", () => {
    expect([0, 1, 2].map(i => odds.classifyObOutcome(null, i, 3))).toEqual(["home", "draw", "away"]);
    expect(odds.classifyObOutcome({}, "0", 2)).toBe("away");
    expect(odds.classifyObOutcome({}, 0, "2")).toBe("other");
  });
  it("collects playData, main/add bags and extras in order without copying plays", () => {
    const a = {}, b = {}, c = {}, d = {};
    const row = { playData: [a, null, 1, [], false], hpsData: [{ hps: [b], hpsAdd: [c] }], hpsCorner: [d] };
    const result = odds.playsFromObMatchRow(row);
    expect(result).toEqual([a, row.playData[3], b, c, d]); expect(result[0]).toBe(a); expect(result[4]).toBe(d);
  });
  it("accepts a single hpsData bag and rejects nonarray containers and row arrays", () => {
    const p = { hpid: "4" };
    expect(odds.playsFromObMatchRow({ hpsData: { hps: [p] }, playData: p, hpsCorner: p })).toEqual([p]);
    for (const row of [null, [], false, 1, "bad"]) expect(odds.playsFromObMatchRow(row)).toEqual([]);
  });
  it("retains fallback play rows and hpId detail alias", () => {
    expect(odds.extractObPlaySelections(null)).toEqual([{ hpid: "", marketCode: "ob:x", period: "", name: "ob:x", line: null, selections: [] }]);
    expect(odds.extractObPlaySelections({ hpId: "19", hv: "-0.5" })[0]).toMatchObject({ hpid: "19", marketCode: "spreads", period: "ht", line: -0.5 });
  });
  it("prioritizes nonempty nested lines over direct lines and keeps all line order", () => {
    const ol = [selection("h", "1"), selection("a", "2")];
    const row = { hpid: "4", hps: [{ hl: [{ hv: "2.5", ol }, { hv: "1.5", ol }] }], hl: { hv: "9.5", ol } };
    expect(odds.extractObPlaySelections(row).map(r => r.line)).toEqual([2.5, 1.5]);
    expect(odds.extractObPlaySelections({ ...row, hps: [{}] }).map(r => r.line)).toEqual([9.5]);
  });
  it("accepts direct outcome arrays and retains null outcome placeholders", () => {
    const result = odds.extractObPlaySelections({ hpid: "4", hv: "0", ol: [null, selection(0, "2")] })[0];
    expect(result.selections).toEqual([{ side: "home", oid: "", odds: 0, name: "home" }, { side: "away", oid: "0", odds: 1.9, name: "away" }]);
  });
  it("uses ov2 before ov, retaining invalid and zero ov2 precedence", () => {
    const rows = odds.extractObPlaySelections(play("4", [
      { oid: "h", ov2: "bad", ov: 190000 }, { oid: "a", ov2: 0, ov: 190000 }, { oid: "x", ov2: "", ov: 190000 },
    ]))[0].selections;
    expect(rows.map(r => r.odds)).toEqual([0, 0, 1.9]);
  });
  it("keeps scaled European odds thresholds and low-odds Hong Kong fallback", () => {
    const values = [189000, -10000, 9999, 2, 1, -0.5, 0, Infinity];
    expect(odds.extractObPlaySelections(play("4", values.map((ov, i) => ({ oid: i, ov }))))[0].selections.map(r => r.odds))
      .toEqual([1.89, -0.1, 9999, 2, 2, 3, 0, 0]);
  });
  it("maps full/half/quarter markets and clears only moneyline handicap lines", () => {
    const rows = odds.listBetsFromObPlayData(["1", "17", "25", "4", "19", "143", "2", "18", "26"].map(hpid => play(hpid, [selection("h", "1"), selection("a", "2")])));
    expect(rows.map(r => r.marketCode)).toEqual(["moneyline", "ht_moneyline", "moneyline", "spreads", "ht_spreads", "spreads", "totals", "ht_totals", "totals"]);
    expect(rows.map(r => r.line)).toEqual([null, null, null, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
  });
  it("reorders home/away/draw by label and picks the first duplicate side", () => {
    const row = odds.listBetsFromObPlayData([play("1", [selection("a", "2", 210000), selection("d", "X", 320000), selection("h", "1", 190000), selection("h2", "1", 180000)])])[0];
    expect(row).toMatchObject({ homeOid: "h", awayOid: "a", drawOid: "d", homeOdds: 1.9, awayOdds: 2.1, drawOdds: 3.2 });
  });
  it("counts live selections by ID or positive odds but picks from all original selections", () => {
    const row = odds.listBetsFromObPlayData([play("4", [{ ot: "1", ov: 0 }, selection("a", "2"), selection("other", "other")])])[0];
    expect(row.homeOid).toBe(""); expect(row.homeOdds).toBe(0); expect(row.awayOid).toBe("a");
    expect(odds.listBetsFromObPlayData([play("4", [{ ov: 0 }, { ov: 190000 }])])).toEqual([]);
  });
  it("retains unknown two/three-way markets while omitting unknown N-way markets", () => {
    const outcomes = [selection("h", "1"), selection("d", "X"), selection("a", "2"), selection("x", "other")];
    expect(odds.listBetsFromObPlayData([play("114", outcomes.slice(0, 2)), play("114", outcomes.slice(0, 3)), play("114", outcomes)]).map(r => r.marketCode)).toEqual(["ob:114", "ob:114"]);
  });
  it("retains hpId alias asymmetry between detail extraction and list mapping", () => {
    const p = { hpId: "18", ol: [selection("o", "Over"), selection("u", "Under")] };
    expect(odds.extractObPlaySelections(p)[0]).toMatchObject({ marketCode: "totals", period: "ht" });
    expect(odds.listBetsFromObPlayData([p])[0]).toMatchObject({ hpid: "", marketCode: "ob:x", period: "", homeOid: "o", awayOid: "u" });
  });
  it("retains mutable market mapping and list hpid set identity", () => {
    const original = odds.OB_HPID_MARKET[4];
    try { odds.OB_HPID_MARKET[4] = { marketCode: "custom", period: "ht" };
      expect(odds.listBetsFromObPlayData([play("4", [selection("h", "1"), selection("a", "2")])])[0].marketCode).toBe("ht_custom");
      expect([...odds.OB_FOOTBALL_LIST_HPIDS]).toEqual(["4", "2", "19", "18"]);
    } finally { odds.OB_HPID_MARKET[4] = original; }
  });
  it("preserves getter order and lets conversion failures escape unchanged", () => {
    const trace = [], failure = new Error("original failure");
    expect(() => odds.decodeObSportPbPayload({ get data() { trace.push("data"); throw failure; } })).toThrow(failure);
    expect(trace).toEqual(["data"]);
    expect(() => odds.hkToDecimal({ valueOf() { throw failure; } })).toThrow(failure);
    expect(() => odds.extractObPlaySelections({ hpid: "4", ol: [{ ov: Symbol("raw") }] })).toThrow(TypeError);
    expect(odds.listBetsFromObPlayData({})).toEqual([]);
  });
});
