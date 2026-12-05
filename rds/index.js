/**
 * 数据层唯一入口 — 所有数据库读写均从此文件 import。
 * 内部走 RDS（pg）；业务代码勿直连 impl / rds/*_store。
 *
 * 模块地图：
 *   impl_rds.js              — facade，re-export 各 rds/*_store.js
 *   rds/orders_store.js      — orders 读写与 SaveOrderBind
 *   rds/auth_store.js          — JWT 登录/刷新/会话
 *   rds/platform_collector_store.js — SaveMatch/SaveBet/LiveTimer 采集
 *   rds/client_matches_store.js — matcher matchMerge 写入 client_matches
 *   rds/profile_store.js 等  — profile / player / money_log
 *   rds/team_store.js        — canonical_teams / team_venue_maps
 *   rds/sport_*_store.js     — N3 体育分表（venue 命名；不写电竞 client_matches）
 *   rds/matcher_store.js     — matcher UI/ops 专用查询与运维 SQL
 *   order_link_filter — LinkID 分类（hash/套利/占位）
 *   archive_stale.js  — client_matches 时间归档兜底；platform_* 由 SaveMatch 快照生命周期负责
 *
 * 本地 JSON / 路径见 @changmen/storage（非本包职责）。
 */

import { loadChangmenEnv } from "@changmen/storage/load_env";
export { saveMoneyLogWithEvidence, fetchMoneyLogEvidence } from "./money_log_evidence.ts";
export { fetchAdminBlackMoney } from "./admin_black_money.js";
export { upsertPmGtcOrders } from "./rds/orderModes/gtc/pm_gtc_orders_store.js";
export { financialOrdersRelation } from "./rds/native_orders.js";
export { fetchOrderExecutionIdentities, fetchOrdersByExecutionPage } from "./rds/orderModes/read.js";
export { listPmGtc, listPmGtcByIds, createPmGtc, mutatePmGtc } from "./rds/orderModes/gtc/pm_gtc_store.js";
export { savePmGtcConfirmedResult } from "./rds/orderModes/gtc/pm_gtc_results.js";
export { listPmGtcClientImport } from "./rds/orderModes/gtc/pm_gtc_client_import.js";
export { resolveGtcFinancialOrder } from "./rds/orderModes/gtc/pm_gtc_financial.js";
export { certificateRegistryEnabled, getClientCertificate, listClientCertificates, getClientCertificateDetail, updateClientCertificateLabel, revokeClientCertificates, registerClientCertificate, revokeClientCertificate, authorizeClientCertificate } from './rds/client_certificate_store.js';
export { fetchPmSubmissionLogs } from "./rds/pm_submission_store.js";
export { fetchPlatformPmSports, writePlatformPmSports } from "./rds/platform_pm_sport.js";
export { insertOrderObservations, fetchOrderObservations } from "./rds/order_observation_store.js";
export { ensurePmPrematchSchema, fetchPmPrematchPrices, writePmPrematchPrices } from "./rds/pm_prematch_store.js";

import { describeDbScript, getDbMode } from "./db_script.js";

loadChangmenEnv();

const mode = getDbMode();

const impl = await import("./impl_rds.js");
const team = await import("./rds/team_store.js");

console.log(`[db] ${mode.script} — ${describeDbScript(mode.script)}`);

export {
  CLIENT_MATCH_LIST_DEFAULT,
  CLIENT_MATCH_LIST_HIDDEN,
  isClientMatchListVisible,
} from "./client_match_list_status.js";

export {
  DB_SCRIPT_MODES,
  describeDbScript,
  getDbMode,
  resolveDbScript,
} from "./db_script.js";

export {
  BET_LOG_AFTER_MS,
  BET_LOG_BEFORE_MS,
  betLogMatchesOrder,
  betLogWindowForOrders,
  CHANGMEN_ORDER_LIST_SQL,
  checkLogMatchesOrder,
  extractBetLogOrderId,
  extractBetLogProvider,
  isSuccessBetLogTitle,
  isSuccessCheckLogTitle,
  matchChangmenBetFromLogs,
  orderChangmenBetSqlAnd,
  parseBetLogData,
} from "./order_changmen_bet.js";

export const {
  isAuthConfigured,
  setPlatformMatchId,
  clearPlatformMatchIdsForClientMatchIds,
  clearPlatformMatchIdsPointingAtEnded,
  fetchProfiles,
  fetchProfileById,
  writeProfile,
  writeProfileAsync,
  insertProfile,
  updateUserName,
  updateUserIsAdmin,
  updateUserRole,
  updateUserTeamId,
  fetchTeams,
  upsertTeam,
  deleteTeam,
  writeAccounts,
  writeClientMatches,
  writeClientMatchesAsync,
  fetchClientMatches,
  fetchClientMatchesAll,
  fetchClientMatchesForAlign,
  fetchClientMatchesMeta,
  initLastWrittenIds,
  resolveClientMatchIdForPmSport,
  updateClientMatchPmSport,
  fetchPmSportByClientMatchIds,
  fetchLinkedPolymarketPlatformMatches,
  fetchPlatformCollectorMeta,
  fetchPlatformMatches,
  fetchPlatformBets,
  fetchLiveTimers,
  writePlatformMatches,
  writePlatformMatchesAsync,
  prunePolymarketPlatformMatches,
  prunePredictFunPlatformMatches,
  prunePlatformMatchesByStartBefore,
  markClientMatchesEndedByStartBefore,
  pruneMatchesOlderThanTwoDays,
  pruneMatchesOlderThanCollectPast,
  PLATFORM_MATCH_PAST_PRUNE_MS,
  PB_SNAPSHOT_ORPHAN_GRACE_MS,
  collectorMatchesWriteKey,
  collectorBetsWriteKey,
  collectorTimersWriteKey,
  isStickyPlatformMatchSnapshot,
  shouldIgnoreEmptyPlatformMatchSnapshot,
  platformMatchOrphanCutoffMs,
  resolveSnapshotOrphanBeforeMs,
  writePlatformBets,
  replacePlatformBetsForMatch,
  replacePlatformBetsForMatchAsync,
  syncPlatformBetsForMatchAsync,
  deleteOrphanPlatformBetsAsync,
  writeLiveTimers,
  writeLiveTimersAsync,
  purgePlatformLiveTimers,
  fetchOrdersByDate,
  fetchOrdersByDatePage,
  fetchOrdersByPlayer,
  fetchOrdersByPlayerStrict,
  patchRayMonitorOrders,
  fetchOrdersByPlayerAll,
  fetchOrdersByPlayerOrderIds,
  fetchOrdersByPlayerOrderIdsStrict,
  fetchOrdersByLink,
  fetchOrdersByLinks,
  fetchOrdersByUserOrderIds,
  fetchPredictionSellsByBuyOrderIds,
  fetchOrderByOrderId,
  fetchUserByName,
  fetchUserById,
  fetchProfilesAdmin,
  fetchLeaderboardUsers,
  setUserLeaderboardExcluded,
  fetchOrdersAdminStats,
  fetchOrdersAdminPage,
  fetchUnifiedFootballOrdersAdmin,
  deleteOrdersByIds,
  deletePolymarketSellOrders,
  fetchOrdersAdminAll,
  fetchOrdersForMonthAggregate,
  fetchMoneyLogsForMonthAggregate,
  fetchOrdersForProfitAggregate,
  fetchPlatformAnalytics,
  fetchArbPairAnalytics,
  fetchGameAnalytics,
  fetchHourlyAnalytics,
  fetchAccountAnalytics,
  fetchArbOddsAnalytics,
  fetchValueBetOrderAnalytics,
  fetchValueBetProfitAnalytics,
  fetchObSingleOrderAnalytics,
  fetchPolymarketOrderAnalytics,
  fetchPolymarketOrdersInRange,
  fetchPolymarketOrderStatsInRange,
  fetchMoneyLogsByPlayer,
  fetchMoneyLogById,
  fetchAllMoneyLogs,
  upsertMoneyLog,
  deleteMoneyLogById,
  deleteMoneyLogsByPlayer,
  fetchPlayerByPlatformAndName,
  fetchPlayerByPlatformNameAndPlayerName,
  fetchPlayerByProviderAndVenueMemberId,
  fetchTagPlatforms,
  upsertTagPlatformByName,
  insertPlayerRow,
  fetchPlayerById,
  fetchPlayersByIds,
  fetchPlayersByIdsIncludingDeleted,
  fetchAccountRecordsByOwner,
  fetchAccountRecordsByOwnerStrict,
  fetchDeletedAccountRecordsByOwner,
  fetchPolymarketPlayersForTradeLookup,
  countActivePlayersByOwner,
  savePlayerAccountRecord,
  saveAccountRecordsForOwner,
  batchSavePlayerAccountRecords,
  patchPlayerAccountRecord,
  updatePlayerDisplayName,
  batchUpdatePlayerDisplayNames,
  findVenueAccountKeyConflict,
  findVenueAccountKeyConflictStrict,
  fetchPlayerByVenueAccountKey,
  fetchPlayerByVenueAccountKeyStrict,
  resurrectPlayerRow,
  updatePlayerBalanceRow,
  debitPlayerBalanceRow,
  creditPlayerBalanceRow,
  rechargePlayerBalanceWithMoneyLogRow,
  insertUserLogRow,
  fetchBettingUserLogsInRange,
  fetchUserLogsInRange,
  softDeletePlayerRow,
  softDeletePlayersNotInList,
  upsertOrders,
  claimCreditPfPendingOrderRow,
  adjustPfSellProceedsAfterFeeRow,
  setOrdersInsertedHook,
  setOrdersBoundHook,
  updateOrderBind,
  rebindOrderLink,
  authSignIn,
  authBrowserSession,
  authResolveBrowserSession,
  authSignOut,
  authSignOutBrowserSession,
  authGetUser,
  authGetUserStatus,
  authPeekAccessToken,
  authRefreshToken,
  recordAuthAudit,
  createBrowserSession,
  getBrowserSession,
  isOpaqueRefreshToken,
  issueOpaqueRefreshToken,
  revokeBrowserSession,
  rotateOpaqueRefreshToken,
  writeUserMetadata,
  fetchSportClientMatches,
  fetchSportClientMatchVenueOverrides,
  replaceSportClientMatches,
  writeSportClientMatchesAsync,
  upsertSportClientMatchVenueOverride,
  SPORT_MATCHER_TABLES,
  fetchSportVenueMatches,
  fetchSportVenueBets,
  upsertSportVenueMatches,
  upsertSportVenueBets,
  writeSportVenueMatchesAsync,
  writeSportVenueBetsAsync,
  setSportVenueMatchId,
  pruneSportVenueSnapshot,
  fetchAllSportCanonicalTeams,
  fetchAllSportTeamVenueMaps,
  nextSportManualGbTeamId,
  upsertSportCanonicalTeam,
  upsertSportTeamVenueMap,
  saveSportTeamMappingFireAndForget,
  upsertFootballOrder,
  patchFootballOrderStatus,
  fetchFootballOrderByVenueOrderId,
  fetchFootballOrdersByUser,
  fetchOpenFootballOrdersByUser,
  fetchFootballOrdersAdmin,
  fetchFootballOrdersForMonthAggregate,
  deleteFootballOrdersByIds,
  reservePodBetExecution,
  finalizePodBetExecution,
} = impl;

export const {
  fetchAllCanonicalTeams,
  fetchAllTeamPlatformMaps,
  fetchAllTeamProviderIds,
  fetchTeamProviderId,
  fetchTeamMapsRevision,
  fetchExistingTeamMapKeys,
  loadTeamMapsForMatcher,
  resolvePlatformMatchTeamId,
  lookupTeamMapEntry,
  isPlatformMatchRowFullyIdMapped,
  fetchTeamPlatformMap,
  countTeamMapsForGbId,
  reassignGbTeamId,
  upsertTeamPlatformMaps,
  upsertTeamPlatformMapsBatched,
  upsertCanonicalTeams,
  nextManualGbTeamId,
  fetchCanonicalTeamExact,
  findCanonicalTeamByNormalizedName,
  updateCanonicalTeamById,
  insertCanonicalTeam,
  syncCanonicalTeamNamesFromOb,
  saveTeamMappingFireAndForget,
} = team;

export {
  ARB_LINK_CREATE_AT_TOLERANCE_MS,
  ARB_LINK_MIN,
  VALUE_BET_LINK_BASE,
  OB_SINGLE_LINK_BASE,
  isObSingleLink,
  isManualLink,
  MANUAL_LINK_BASE,
  backendBindLinkFromCreateAt,
  CLIENT_ORDER_LIST_SQL,
  canRebindLinkNewerToOlder,
  isSameOrderMatchMap,
  normalizeOrderMatchKey,
  parseBetMapLabel,
  isArbBindLink,
  isValueBetLink,
  isSingleLegRateLink,
  isConfirmedClientBindLink,
  isBackendBindPlaceholderLink,
  isClientOrderListVisible,
  isCreateAtPlaceholderLink,
  isHashLink,
  isInsertTimePlaceholderLink,
  isOrderListVisible,
  isPbHashOrder,
  orderBelongsToMsRange,
  orderLinkSortKey,
  sqlLinkHomeTsExpr,
  sqlOrderBelongsToRange,
  orderVisibleSqlAnd,
  placeholderLinkFromCreateAt,
  placeholderLinkFromInsertAt,
  shouldAllowOrderBind,
  shouldFireOrderBoundHook,
} from "./order_link_filter.js";

export { ensurePgPoolReady, getPgPool } from "./pg_pool.js";
export { getRdsWriteQueueStats } from "./rds/common.js";

export { migratePlayersJsonToRds } from "./players_json_migrate.js";

export {
  ARCHIVE_SCOPE_ALL,
  ARCHIVE_SCOPE_CLIENT,
  ARCHIVE_SCOPE_LEGACY_PLATFORM,
  ARCHIVE_STALE_MS,
  archiveStaleClientMatchRows,
  archiveStaleRows,
  DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS,
  formatArchiveCounts,
  getArchiveCutoffMs,
  resolveArchiveSpecs,
} from "./archive_stale.js";

export {
  archiveClientMatch,
  forceEndClientMatch,
  clearClientMatchEndedAt,
  deleteClientMatchRow,
  deletePlatformMatchRow,
  fetchClientMatchesDashboard,
  fetchClientMatchesHidden,
  fetchClientMatchesHiddenCount,
  fetchClientMatchIdIndex,
  fetchClientMatchRow,
  fetchLatestClientMatchBuiltAt,
  fetchAllPlatformMatchBindings,
  fetchPlatformMatchesByClientMatchId,
  fetchPlatformMatchesForHiddenClientMatches,
  fetchPlatformMatchesDashboard,
  fetchPlatformMatchesDebugRows,
  fetchPlatformMatchesHomeAway,
  fetchPlatformMatchRow,
  findClientMatchIdByMergeKey,
  getClientMatchIdAdapter,
  insertClientMatchStub,
  isMatcherStoreReady,
  patchClientMatchMatchs,
  reassignPlatformMatchIds,
  setClientMatchPlatformReverse,
  fetchClientMatchPlatformOverrides,
  setClientMatchPlatformSideOverride,
} from "./rds/matcher_store.js";

export {
  buildPgClientConfig,
  getDatabaseUrlCandidates,
  getResolvedDatabaseLabel,
  getResolvedDatabaseUrl,
  hasDatabaseUrlConfig,
  initDatabaseUrl,
  wantsPgSsl,
} from "./resolve_database_url.js";
