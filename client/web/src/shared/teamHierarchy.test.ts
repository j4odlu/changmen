import { describe, expect, it } from "vitest";
import { availableParentTeams, orderTeamHierarchy, teamDisplayLabel, teamSubtreeIds } from "./teamHierarchy";

const teams = [
  { id: "cw", name: "CW", parent_team_id: "kaxi" },
  { id: "other", name: "Other", parent_team_id: null },
  { id: "kk", name: "KK", parent_team_id: "kaxi" },
  { id: "kaxi", name: "KAXI", parent_team_id: null },
  { id: "kk-b", name: "KK-B", parent_team_id: "kk" },
];

describe("team hierarchy helpers", () => {
  it("orders parents before their children and exposes the full path", () => {
    expect(orderTeamHierarchy(teams).map(item => [item.team.id, item.depth, item.label])).toEqual([
      ["kaxi", 0, "KAXI"],
      ["cw", 1, "KAXI / CW"],
      ["kk", 1, "KAXI / KK"],
      ["kk-b", 2, "KAXI / KK / KK-B"],
      ["other", 0, "Other"],
    ]);
    expect(teamDisplayLabel(teams, "kk-b")).toBe("KAXI / KK / KK-B");
    expect(teamDisplayLabel(teams, "missing")).toBe("missing");
  });

  it("treats a team filter as the whole subtree", () => {
    expect([...teamSubtreeIds(teams, "kaxi")]).toEqual(["kaxi", "cw", "kk", "kk-b"]);
    expect([...teamSubtreeIds(teams, "kk")]).toEqual(["kk", "kk-b"]);
    expect([...teamSubtreeIds(teams, "missing")]).toEqual(["missing"]);
    expect([...teamSubtreeIds(teams, "")]).toEqual([]);
  });

  it("offers only parents that cannot create a cycle", () => {
    expect(availableParentTeams(teams, "kaxi").map(item => item.team.id)).toEqual(["other"]);
    expect(availableParentTeams(teams, "kk").map(item => item.team.id)).toEqual(["kaxi", "cw", "other"]);
    expect(availableParentTeams(teams).map(item => item.team.id)).toEqual(["kaxi", "cw", "kk", "kk-b", "other"]);
  });

  it("does not hang on orphaned or cyclic legacy rows", () => {
    const malformed = [
      { id: "a", name: "A", parent_team_id: "b" },
      { id: "b", name: "B", parent_team_id: "a" },
      { id: "orphan", name: "Orphan", parent_team_id: "missing" },
      { id: "self", name: "Self", parent_team_id: "self" },
    ];
    const ordered = orderTeamHierarchy(malformed);
    expect(new Set(ordered.map(item => item.team.id))).toEqual(new Set(["a", "b", "orphan", "self"]));
    expect(ordered).toHaveLength(4);
    expect([...teamSubtreeIds(malformed, "a")]).toEqual(["a", "b"]);
  });
});
