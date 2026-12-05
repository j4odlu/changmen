import { ensureTeamPlugin, loadSnapshot, normalizeMatchesShape, resetTeamPluginCache } from "../compose/io/snapshot.ts";
import type { ComposerSnapshot, LoadSnapshotOptions } from "../types/composer-snapshot.ts";
import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";

const raw = { OB: [{ SourceMatchID: 0, metadata: { label: "venue" } }], RAY: { r: { SourceMatchID: "r", metadata: { label: "venue" } } } } as const;
const normalized = normalizeMatchesShape(raw);
const label: "venue" | undefined = normalized.OB.s?.metadata.label;
const matches: PlatformMatchBuckets = normalized;
const plugin: Promise<void> = ensureTeamPlugin();
const reset: void = resetTeamPluginCache();
const options: LoadSnapshotOptions = { registerTeams: false };
const pending: Promise<ComposerSnapshot> = loadSnapshot(options);
async function checkResult() {
  const out = await pending;
  const scope: "all" = out.clientMatchSnapshotScope;
  const version: string | null = out.clientMatchSnapshotVersion;
  const count: number | undefined = out.teamReg?.registered;
  const updated: number | undefined = out.nameSync?.updated;
  const ids: ReadonlyMap<unknown, unknown> | null = out.platformBindingsByClientId;
  // @ts-expect-error Full lifecycle rows are read-only snapshot input.
  out.clientRows.push({ id: 7 });
  // @ts-expect-error The lifecycle version can be absent when the store is unavailable.
  const alwaysVersion: string = out.clientMatchSnapshotVersion;
  // @ts-expect-error Registration can be disabled or fail.
  const alwaysRegistered: number = out.teamReg.registered;
  void [scope, version, count, updated, ids, alwaysVersion, alwaysRegistered];
}
// @ts-expect-error Source buckets must contain match rows, not numbers.
normalizeMatchesShape({ OB: [7] });
// @ts-expect-error Registration is a boolean option.
loadSnapshot({ registerTeams: "yes" });
// @ts-expect-error No unrelated loader flag is part of the interface.
loadSnapshot({ onlyActive: true });
void [label, matches, plugin, reset, checkResult];
