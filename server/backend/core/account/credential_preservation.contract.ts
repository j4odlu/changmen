import type * as tokenEntry from "./account_token_preserve.js";
import type * as sportEntry from "./ob_sport_account.js";
import * as tokenImplementation from "./account_token_policy.ts";
import * as sportImplementation from "./ob_sport_credential_policy.ts";

const tokenBoundary: typeof tokenEntry = tokenImplementation;
const tokenReverse: typeof tokenImplementation = tokenBoundary;
const sportBoundary: typeof sportEntry = sportImplementation;
const sportReverse: typeof sportImplementation = sportBoundary;
const raw: Record<string, unknown> = tokenImplementation.preserveStoredAccountToken(null, { token: 7 });
const projection: sportEntry.SportObCredential = sportImplementation.cloneSportOb({ token: 7 });
const merged: sportEntry.SportObCredential | undefined = sportImplementation.mergeSportObPatch(null, {});
const saved: sportEntry.PreservedObAccount = sportImplementation.preserveSportObOnAccountSave({}, null);
const message: string = sportImplementation.validateSportObMemberBinding(null, {});
// @ts-expect-error Stored token values remain raw and can be non-string.
const coercedToken: string = raw.token;
// @ts-expect-error A merge without any token returns undefined.
const alwaysMerged: sportEntry.SportObCredential = sportImplementation.mergeSportObPatch({}, {});
// @ts-expect-error A cloned group can have no token.
const requiredToken: string = projection.token;
// @ts-expect-error Normalized sport credential fields are strings.
const invalidSport: sportEntry.SportObCredential = { gateway: 7 };
void [tokenBoundary, tokenReverse, sportBoundary, sportReverse, raw, projection, merged, saved, message, coercedToken, alwaysMerged, requiredToken, invalidSport];
