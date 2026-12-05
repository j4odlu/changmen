import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { getGameCodeForPlatformId as sharedLookup } from "@changmen/shared/catalog/game_catalog";
import { getGameCodeForPlatformId, resolveUiGame } from "../lib/game_ui.ts";

describe("game UI behavior preserved during TS migration", () => {
  it("keeps A8 display names and sports catalog names", () => {
    assert.deepEqual(resolveUiGame("RAY", 140), { code: "cs2", name: "CS:GO" });
    assert.deepEqual(resolveUiGame("Polymarket", "nba"), { code: "nba", name: "美职篮" });
    assert.deepEqual(resolveUiGame("Polymarket", "epl"), { code: "epl", name: "英超" });
  });

  it("returns null for unknown platforms and IDs instead of inventing a UI game", () => {
    for (const id of [undefined, null, "", 0, "missing", NaN, Infinity]) assert.equal(resolveUiGame("RAY", id), null);
    assert.equal(resolveUiGame("unknown-platform", "cs2"), null);
  });

  it("preserves platform normalization and exact native ID whitespace", () => {
    assert.deepEqual(resolveUiGame(" ray ", "140"), { code: "cs2", name: "CS:GO" });
    assert.equal(resolveUiGame("RAY", " 140 "), null);
  });

  it("respects each platform's existing alias case sensitivity", () => {
    assert.deepEqual(resolveUiGame("Polymarket", "COUNTER-STRIKE"), { code: "cs2", name: "CS:GO" });
    assert.deepEqual(resolveUiGame("PB", "csgo"), { code: "cs2", name: "CS:GO" });
    assert.equal(resolveUiGame("PB", "CSGO"), null);
  });

  it("re-exports the shared lookup and allocates independent result objects", () => {
    assert.equal(getGameCodeForPlatformId, sharedLookup);
    const first = resolveUiGame("RAY", 140), second = resolveUiGame("RAY", 140);
    assert.notEqual(first, second); assert.deepEqual(Object.keys(first), ["code", "name"]);
    first.name = "changed";
    assert.equal(second.name, "CS:GO"); assert.equal(resolveUiGame("RAY", 140).name, "CS:GO");
  });

  it("retains input coercion order and passes conversion exceptions through", () => {
    const calls = [], platform = Object.freeze({ toString() { calls.push("platform"); return "RAY"; } }), id = Object.freeze({ toString() { calls.push("id"); return "140"; } });
    assert.deepEqual(resolveUiGame(platform, id), { code: "cs2", name: "CS:GO" });
    assert.deepEqual(calls, ["platform", "id"]);
    const failure = new Error("invalid source ID");
    assert.throws(() => resolveUiGame("RAY", { toString() { throw failure; } }), error => error === failure);
  });
});
