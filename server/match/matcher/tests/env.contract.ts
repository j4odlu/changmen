import { MATCHER_ROOT } from "../lib/env.ts";
import "../lib/env_composer.ts";

// Compile-only: the loader exposes only its existing root path.
const root: string = MATCHER_ROOT;
type ComposerExports = keyof typeof import("../lib/env_composer.ts");
type NoComposerExports = ComposerExports extends never ? true : false;
const noExports: NoComposerExports = true;
// @ts-expect-error The path is textual, not a URL instance.
const url: URL = MATCHER_ROOT;
void [root, noExports, url];
