export { isComposerWriteEnabled } from "./lib/config.ts";
export { assertComposerMayWrite } from "./lib/write_guard.ts";
export { startMatcherLoop } from "./loop.ts";
export { composeOnce } from "./compose/compose_once.ts";
export { runComposerOnce, startComposerLoop } from "./compose/loop.ts";
export { applyPlatformBindings, clusterByGbThenName } from "./compose/cluster/merge_clusters.ts";
export {
  checkBetsWithinPeriods,
  checkHomeSlotConsistency,
  checkNotSamePhysicalSide,
  checkReverseSubsetOfSources,
  checkSourcesMatchLockTeams,
  checkUnlockedEmpty,
} from "./compose/invariants.ts";
export { filterActiveClientMatches, isClientMatchEnded } from "./compose/shape/ended_filter.ts";
export { applyLiveShape, filterMultiPlatform } from "./compose/shape/live_shape.ts";
export {
  LOCK_ANCHOR_PLATFORMS,
  pickLockFromAnchors,
  resolveOrientationLock,
  sideModeAgainstLock,
} from "./compose/sides/orientation_lock.ts";
export { projectClientMatchSides, projectList, projectPlatformSource, resolveRawSourceForMap } from "./compose/sides/project_sources.ts";
export {
  collectPeriods,
  resolveMatchStructure,
  resolveRowBo,
  resolveRowStructure,
} from "./compose/structure/resolve_structure.ts";
export {
  listPbEventIdsForProjection,
  listPbRotNumSiblings,
  isPbRotGroupCollision,
} from "./compose/normalize/pb_rotnum_collapse.ts";
export { clientMatchWriteRow, gbTeamIdForWrite } from "./compose/write_payload.ts";
