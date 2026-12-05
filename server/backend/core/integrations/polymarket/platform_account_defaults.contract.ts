import {enrichPmAccountFromPlatformDefaults} from './platform_account_defaults.ts';
import type {PmDefaultsAccount} from './platform_account_defaults.ts';
declare const account: PmDefaultsAccount;
const result: PmDefaultsAccount | null | undefined = enrichPmAccountFromPlatformDefaults(account);
const absent: PmDefaultsAccount | null | undefined = enrichPmAccountFromPlatformDefaults();
const nullable: PmDefaultsAccount | null | undefined = enrichPmAccountFromPlatformDefaults(null);
if (result) {
  const rawGateway: unknown = result.gateway;
  const extraField: unknown = result.extraField;
  // @ts-expect-error Default enrichment preserves raw fields rather than promising strings.
  const gateway: string = result.gateway;
  void [rawGateway, extraField, gateway];
}
// @ts-expect-error Enrichment is synchronous.
const promise: Promise<unknown> = enrichPmAccountFromPlatformDefaults(account);
// @ts-expect-error Null and undefined remain possible return values.
const guaranteed: PmDefaultsAccount = enrichPmAccountFromPlatformDefaults();
void [result, absent, nullable, promise, guaranteed];
