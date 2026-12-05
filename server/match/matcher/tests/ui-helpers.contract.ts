import { logMatcherApiErr, logMatcherApiOk, logMatcherApiWarn } from "../ui/matcher_api_log.ts";
import { formatPmMatchStatus } from "../ui/pm_match_status.ts";
import type { MatcherApiLogResult, MatcherPmStatusDisplay, MatcherPmStatusSnapshot } from "../types/ui-helpers.ts";
const detail: MatcherApiLogResult = Object.freeze({ logLines: Object.freeze(["detail", 0]), matchMerge: { matchCount: 0 } });
const logged: void = logMatcherApiOk("/api/test", detail);
logMatcherApiOk("/api/test", null);
logMatcherApiWarn("/api/test", new Error("message"));
logMatcherApiWarn("/api/test", undefined, "skip");
logMatcherApiErr("/api/test", { message: 0 });
const snapshot: MatcherPmStatusSnapshot = Object.freeze({ live: true, period: "2/3", scoreRaw: "1-0", mapScore: Object.freeze({ home: 1, away: 0 }) });
const status: MatcherPmStatusDisplay = formatPmMatchStatus(snapshot);
const kind: MatcherPmStatusDisplay["kind"] = status.kind;
formatPmMatchStatus(null);
formatPmMatchStatus(undefined);
// @ts-expect-error Log routes are named strings.
logMatcherApiOk(123, detail);
// @ts-expect-error Log line collections are arrays, not strings.
logMatcherApiOk("/api/test", { logLines: "detail" });
// @ts-expect-error Warning labels are strings.
logMatcherApiWarn("/api/test", null, 0);
// @ts-expect-error Normalized map scores expose numeric counters.
formatPmMatchStatus({ mapScore: { home: "1", away: 0 } });
// @ts-expect-error Display kinds are the existing finite state set.
const invalid: MatcherPmStatusDisplay = { label: "new state", kind: "new" };
void [logged, kind, invalid];
