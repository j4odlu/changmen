import {
  COMPOSER_ARCHIVE_INTERVAL_MS, COMPOSER_INTERVAL_MS, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS,
  MATCHER_INTERVAL_MS, MATCHER_UI_PORT, isComposerForceReanchor, isComposerPbRotnumCollapse,
  isComposerStickyOrientation, isComposerWriteEnabled, isMatcherProduction, isMatcherSkipAuthEnabled,
} from "@changmen/matcher/lib/config.js";
import { isMatcherSkipAuthEnabled as directAuth } from "../lib/auth_config.ts";
import { DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS } from "@changmen/db";

// Compile-only: the existing public JS specifier resolves to the typed source.
const numbers: number[] = [COMPOSER_ARCHIVE_INTERVAL_MS, COMPOSER_INTERVAL_MS, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS, MATCHER_INTERVAL_MS, MATCHER_UI_PORT, DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS];
const switches: boolean[] = [isComposerForceReanchor(), isComposerPbRotnumCollapse(), isComposerStickyOrientation(), isComposerWriteEnabled(), isMatcherProduction(), isMatcherSkipAuthEnabled(), directAuth()];
// @ts-expect-error Runtime numeric configuration remains numeric, including NaN/Infinity.
const intervalText: string = MATCHER_INTERVAL_MS;
// @ts-expect-error Switches read the environment; no override argument is accepted.
isComposerWriteEnabled(true);
// @ts-expect-error The auth helper retains its zero-argument contract.
directAuth("test");
// @ts-expect-error The narrow DB declaration does not invent unrelated APIs.
import { imaginaryMatcherDbApi } from "@changmen/db";
void [numbers, switches, intervalText, imaginaryMatcherDbApi];
