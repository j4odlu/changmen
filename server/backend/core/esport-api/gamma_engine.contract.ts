import type * as entry from "./sport_gamma_fetch.js";
import * as native from "./sport_gamma_engine.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const options: entry.SportGammaOptions = { sportKey: ["epl", "lal"], gameCode: "unknown_fb", tagIds: ["100350"], lineMarkets: true, leagueAliases: { col: "uecl" }, pastMs: 0 };
const rows: Promise<unknown[]> = native.fetchSportAsClientMatchDtos(options, { forceRefresh: "false" });
native.clearSportGammaCache({ raw: true });
// @ts-expect-error Saved cache rows are not guaranteed to have the live projection shape.
const normalized: Promise<{ ID: number; Bets: object[] }[]> = rows;
// @ts-expect-error The caller must supply a sport key and fallback game code.
native.fetchSportAsClientMatchDtos({ tagIds: ["100350"] });
// @ts-expect-error A configured series list must remain an array.
native.fetchSportAsClientMatchDtos({ sportKey: "mlb", gameCode: "mlb", defaultSeriesIds: "one" });
void [boundary, reverse, options, rows, normalized];
