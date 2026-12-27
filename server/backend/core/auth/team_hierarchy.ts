/** Pure helpers for the flat `teams` table plus its optional `parent_team_id`. */
export interface TeamHierarchyRow {
  id?: unknown;
  parent_team_id?: unknown;
  parentTeamId?: unknown;
}

export function teamHierarchyId(team: TeamHierarchyRow | null | undefined): string {
  const raw = team?.id;
  return raw == null ? "" : String(raw);
}

export function teamHierarchyParentId(team: TeamHierarchyRow | null | undefined): string {
  const raw = team?.parent_team_id ?? team?.parentTeamId;
  return raw == null ? "" : String(raw).trim();
}

/** Includes every root and all of its descendants; tolerant of missing rows and cycles. */
export function collectTeamSubtreeIds(
  teams: readonly TeamHierarchyRow[] | null | undefined,
  rootIds: Iterable<string>,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const team of teams || []) {
    const id = teamHierarchyId(team);
    const parent = teamHierarchyParentId(team);
    if (!id || !parent || parent === id)
      continue;
    const children = childrenByParent.get(parent);
    if (children)
      children.push(id);
    else
      childrenByParent.set(parent, [id]);
  }
  const result = new Set<string>();
  const queue = [...rootIds].filter(Boolean);
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index]!;
    if (result.has(id))
      continue;
    result.add(id);
    for (const child of childrenByParent.get(id) || []) {
      if (!result.has(child))
        queue.push(child);
    }
  }
  return result;
}

/** Rejects self-parenting and any proposed parent whose ancestor chain is invalid. */
export function wouldCreateTeamCycle(
  teams: readonly TeamHierarchyRow[] | null | undefined,
  teamId: string,
  parentTeamId: string,
): boolean {
  if (!teamId || !parentTeamId)
    return false;
  if (teamId === parentTeamId)
    return true;
  const byId = new Map<string, TeamHierarchyRow>();
  for (const team of teams || []) {
    const id = teamHierarchyId(team);
    if (id)
      byId.set(id, team);
  }
  const seen = new Set<string>();
  let cursor = parentTeamId;
  while (cursor) {
    if (cursor === teamId || seen.has(cursor))
      return true;
    seen.add(cursor);
    const parent = byId.get(cursor);
    if (!parent)
      return false;
    cursor = teamHierarchyParentId(parent);
  }
  return false;
}
