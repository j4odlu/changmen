import type * as entry from './config.js';
import * as native from './a8_credential_config.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const raw: entry.A8Credentials = native.resolveA8Credentials(null);
const file: entry.A8FileConfig | null = native.loadA8ConfigFile();
const saved: entry.SavedA8Config = native.saveA8Config({ userName: 12, password: true });
const defaults: entry.A8DefaultCredentials = native.getHardcodedCredentials();
const flag: boolean = native.isA8AuthEnabled();
const location: string = native.CONFIG_FILE;
const site: typeof entry.A8_FORWARD_SITE = native.A8_FORWARD_SITE;
// @ts-expect-error File credentials are deliberately not coerced to strings on read.
const normalized: string = raw.userName;
// @ts-expect-error A valid file is not guaranteed to exist.
const alwaysFile: entry.A8FileConfig = native.loadA8ConfigFile();
// @ts-expect-error Saving requires an object, whose fields are validated at runtime.
native.saveA8Config(null);
// @ts-expect-error The existing save result timestamp is numeric.
const stringTime: string = saved.updatedAt;
void [boundary, reverse, raw, file, saved, defaults, flag, location, site, normalized, alwaysFile, stringTime];
