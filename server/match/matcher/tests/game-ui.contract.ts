import type { MatcherUiGame } from "../lib/game_ui.ts";
import { getGameCodeForPlatformId, resolveUiGame } from "../lib/game_ui.ts";

const fromNumber: MatcherUiGame | null = resolveUiGame("RAY", 140);
const fromString: MatcherUiGame | null = resolveUiGame("Polymarket", "nba");
resolveUiGame("RAY", undefined);
resolveUiGame("RAY", null);
if (fromNumber) {
  const code: string = fromNumber.code;
  const name: string = fromNumber.name;
  void [code, name];
}
const lookup: string | null = getGameCodeForPlatformId("RAY", "140");
// @ts-expect-error Unknown catalog entries still produce null.
const guaranteed: MatcherUiGame = resolveUiGame("RAY", "missing");
// @ts-expect-error The platform selector is a platform name.
resolveUiGame(7, "140");
// @ts-expect-error Native game IDs use the established scalar ID boundary.
resolveUiGame("RAY", { id: "140" });
void [fromString, lookup, guaranteed];
