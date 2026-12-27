export interface TeamHierarchyNode {
  id: string;
  name: string;
  parent_team_id?: string | null;
  parentTeamId?: string | null;
}

export interface OrderedTeam<T extends TeamHierarchyNode> {
  team: T;
  depth: number;
  path: string;
  label: string;
}

const teamNameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

function teamParentId(team: TeamHierarchyNode): string {
  const raw = team.parent_team_id ?? team.parentTeamId;
  return raw == null ? "" : String(raw).trim();
}

function byTeamName<T extends TeamHierarchyNode>(a: T, b: T): number {
  return teamNameCollator.compare(a.name, b.name) || teamNameCollator.compare(a.id, b.id);
}

/** Depth-first order with every parent immediately followed by its children. */
export function orderTeamHierarchy<T extends TeamHierarchyNode>(
  teams: readonly T[],
): OrderedTeam<T>[] {
  const nodes = new Map<string, T>();
  for (const team of teams) {
    if (team?.id && !nodes.has(team.id))
      nodes.set(team.id, team);
  }
  const children = new Map<string, T[]>();
  const roots: T[] = [];
  for (const team of nodes.values()) {
    const parentId = teamParentId(team);
    if (parentId && parentId !== team.id && nodes.has(parentId)) {
      const list = children.get(parentId);
      if (list)
        list.push(team);
      else
        children.set(parentId, [team]);
    }
    else {
      roots.push(team);
    }
  }
  roots.sort(byTeamName);
  for (const list of children.values())
    list.sort(byTeamName);

  const ordered: OrderedTeam<T>[] = [];
  const visited = new Set<string>();
  const visit = (team: T, depth: number, ancestors: string[]) => {
    if (visited.has(team.id))
      return;
    visited.add(team.id);
    const names = [...ancestors, team.name];
    const path = names.join(" / ");
    ordered.push({ team, depth, path, label: path });
    for (const child of children.get(team.id) || [])
      visit(child, depth + 1, names);
  };
  for (const root of roots)
    visit(root, 0, []);
  // Corrupt legacy data may contain a cycle disconnected from every root. Show it once.
  const remaining = [...nodes.values()].filter(team => !visited.has(team.id)).sort(byTeamName);
  for (const team of remaining)
    visit(team, 0, []);
  return ordered;
}

/** The selected team plus every descendant; missing teams are still returned as a singleton. */
export function teamSubtreeIds<T extends TeamHierarchyNode>(
  teams: readonly T[],
  rootTeamId: string,
): Set<string> {
  const result = new Set<string>();
  if (!rootTeamId)
    return result;
  const children = new Map<string, string[]>();
  for (const team of teams) {
    const parentId = teamParentId(team);
    if (!team?.id || !parentId || parentId === team.id)
      continue;
    const list = children.get(parentId);
    if (list)
      list.push(team.id);
    else
      children.set(parentId, [team.id]);
  }
  const queue = [rootTeamId];
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index]!;
    if (result.has(id))
      continue;
    result.add(id);
    for (const child of children.get(id) || []) {
      if (!result.has(child))
        queue.push(child);
    }
  }
  return result;
}

/** Path label for a team; falls back to the raw id for unknown legacy teams. */
export function teamDisplayLabel<T extends TeamHierarchyNode>(
  teams: readonly T[],
  teamId: string,
): string {
  if (!teamId)
    return "";
  return orderTeamHierarchy(teams).find(item => item.team.id === teamId)?.label || teamId;
}

/** Teams that may be chosen as a parent without creating a cycle. */
export function availableParentTeams<T extends TeamHierarchyNode>(
  teams: readonly T[],
  currentTeamId = "",
): OrderedTeam<T>[] {
  const blocked = currentTeamId ? teamSubtreeIds(teams, currentTeamId) : new Set<string>();
  return orderTeamHierarchy(teams).filter(item => !blocked.has(item.team.id));
}
