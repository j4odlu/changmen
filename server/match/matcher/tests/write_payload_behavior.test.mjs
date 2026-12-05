import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { clientMatchWriteRow, gbTeamIdForWrite } from "../compose/write_payload.ts";

describe("write payload behavior preserved during TS migration", () => {
  it("uses truthiness for clear flags and nullishness for team IDs", () => {
    for (const flag of [true, 1, "0", [], {}]) {
      assert.equal(gbTeamIdForWrite({ _clearGbLock: flag, HomeGbTeamId: "h", AwayGbTeamId: "a" }, "home"), 0);
      assert.equal(gbTeamIdForWrite({ _clearGbLock: flag, HomeGbTeamId: "h", AwayGbTeamId: "a" }, "away"), 0);
    }
    for (const value of [0, "", false, NaN, "id"]) {
      assert.equal(gbTeamIdForWrite({ _clearGbLock: false, HomeGbTeamId: value }, "home"), value);
    }
    assert.equal(gbTeamIdForWrite(null, "home"), null);
    assert.equal(gbTeamIdForWrite({ AwayGbTeamId: null }, "away"), null);
  });

  it("selects away only for the exact away string and otherwise selects home", () => {
    const row = { HomeGbTeamId: "h", AwayGbTeamId: "a" };
    for (const side of [undefined, null, "HOME", "Away", "", 0]) assert.equal(gbTeamIdForWrite(row, side), "h");
    assert.equal(gbTeamIdForWrite(row, "away"), "a");
  });

  it("retains numeric coercion, including invalid ID, negative values and infinity", () => {
    const result = clientMatchWriteRow({ ID: "invalid", StartTime: "-1", BO: Infinity, Round: "3", RoundStart: NaN }, 123);
    assert.equal(Number.isNaN(result.id), true);
    assert.deepEqual([result.start_time, result.bo, result.round, result.round_start], [-1, Infinity, 3, 0]);
    assert.equal(Object.is(clientMatchWriteRow({ ID: -0, Round: -0 }, 1).id, -0), true);
    assert.equal(Object.is(clientMatchWriteRow({ ID: -0, Round: -0 }, 1).round, -0), false);
  });

  it("keeps the different truthiness rules for merge keys and display strings", () => {
    const result = clientMatchWriteRow({ ID: 1, MergeKey: 0, Title: false, Game: 0, GameID: "0" }, 1);
    assert.deepEqual([result.merge_key, result.title, result.game, result.game_id], [null, "", "", "0"]);
    const whitespace = clientMatchWriteRow({ MergeKey: " ", Title: " A ", Game: " B ", GameID: " C " }, 1);
    assert.deepEqual([whitespace.merge_key, whitespace.title, whitespace.game, whitespace.game_id], [" ", " A ", " B ", " C "]);
  });

  it("reuses supplied collections and returns a new payload without mutating input", () => {
    const source = { HomeID: "h" }, bet = { Sources: { OB: source } }, matchs = { OB: "o" }, bets = [bet], reverse = ["OB"];
    const row = Object.freeze({ ID: 1, Matchs: matchs, Bets: bets, Reverse: reverse, metadata: "not stored" });
    const first = clientMatchWriteRow(row, 123), second = clientMatchWriteRow(row, 123);
    assert.notEqual(first, row); assert.notEqual(first, second);
    assert.equal(first.matchs, matchs); assert.equal(first.bets, bets); assert.equal(first.reverse, reverse);
    assert.equal(first.bets[0].Sources.OB, source);
    assert.equal(Object.hasOwn(first, "metadata"), false);
    assert.equal(Object.hasOwn(row, "BO"), false);
  });

  it("creates independent fallbacks for missing collections and only accepts arrays for reverse", () => {
    const a = clientMatchWriteRow({}, 1), b = clientMatchWriteRow({}, 1);
    assert.deepEqual([a.matchs, a.bets, a.reverse], [{}, [], []]);
    assert.notEqual(a.matchs, b.matchs); assert.notEqual(a.bets, b.bets); assert.notEqual(a.reverse, b.reverse);
    assert.deepEqual(clientMatchWriteRow({ Reverse: "OB" }, 1).reverse, []);
    // The helper has never validated truthy Matchs/Bets values. Preserve that behavior.
    assert.equal(clientMatchWriteRow({ Matchs: "legacy", Bets: "legacy" }, 1).matchs, "legacy");
    assert.equal(clientMatchWriteRow({ Matchs: "legacy", Bets: "legacy" }, 1).bets, "legacy");
  });

  it("distinguishes an absent/empty end time from zero, false, invalid and whitespace", () => {
    for (const endedAt of [null, undefined, ""]) assert.equal(clientMatchWriteRow({}, 123, { endedAt }).ended_at, null);
    for (const endedAt of [0, -0, false, "0", " ", NaN, "invalid"]) assert.equal(clientMatchWriteRow({}, 123, { endedAt }).ended_at, 123);
    for (const endedAt of [-1, "456", Infinity]) assert.equal(clientMatchWriteRow({}, 123, { endedAt }).ended_at, Number(endedAt));
    const builtAt = { identity: true };
    assert.equal(clientMatchWriteRow({}, builtAt, { endedAt: "invalid" }).ended_at, builtAt);
    assert.equal(clientMatchWriteRow({}, builtAt).built_at, builtAt);
  });

  it("keeps payload field order and omission of unrelated input fields", () => {
    const result = clientMatchWriteRow({ extra: 1 }, 123);
    assert.deepEqual(Object.keys(result), ["id", "merge_key", "title", "game", "game_id", "start_time", "bo", "round", "round_start", "reverse", "matchs", "bets", "home_gb_team_id", "away_gb_team_id", "built_at", "ended_at"]);
    assert.equal(Object.hasOwn(result, "extra"), false);
    const wire = JSON.parse(JSON.stringify(result));
    assert.equal(wire.id, null); assert.equal(wire.ended_at, null);
  });

  it("retains getter/coercion order and stops immediately on conversion failure", () => {
    const calls = [], row = new Proxy({}, { get(_target, key) { calls.push(key); return undefined; } });
    clientMatchWriteRow(row, 123, { endedAt: "456" });
    assert.deepEqual(calls, ["ID", "MergeKey", "Title", "Game", "GameID", "StartTime", "BO", "Round", "RoundStart", "Reverse", "Matchs", "Bets", "_clearGbLock", "HomeGbTeamId", "_clearGbLock", "AwayGbTeamId"]);
    calls.length = 0;
    const failure = new Error("invalid numeric id"), bad = { get ID() { calls.push("ID"); throw failure; }, get Title() { calls.push("Title"); return "unused"; } };
    assert.throws(() => clientMatchWriteRow(bad, 123), error => error === failure);
    assert.deepEqual(calls, ["ID"]);
    assert.throws(() => clientMatchWriteRow(null, 123), TypeError);
    assert.throws(() => clientMatchWriteRow({}, 123, null), TypeError);
  });
});
