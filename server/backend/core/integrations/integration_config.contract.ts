import type * as pmEntry from "./polymarket/relayer_config.js";
import * as pm from "./polymarket/relayer_environment_config.ts";
import type * as pfEntry from "./predictfun/house_credentials.js";
import * as pf from "./predictfun/predictfun_environment_credentials.ts";
const pmBoundary: typeof pmEntry = pm;
const pmReverse: typeof pm = pmBoundary;
const pfBoundary: typeof pfEntry = pf;
const pfReverse: typeof pf = pfBoundary;
const api: pmEntry.PolymarketRelayerApiKeyAuth | undefined = pm.loadPolymarketRelayerApiKeyAuth();
const builder: pmEntry.PolymarketBuilderCredentials | undefined = pm.loadPolymarketBuilderCreds();
const mode: pmEntry.PolymarketRelayerAuthMode | null = pm.getPolymarketRelayerAuthMode();
const url: string = pm.getPolymarketRelayerUrl();
const configured: boolean = pm.isPolymarketRelayerConfigured();
const pfUrl: string = pf.resolvePredictFunApiBase();
const pfKey: string = pf.resolvePredictFunApiKey();
const legacy: pfEntry.PredictFunHouseCredentials | null = pf.resolvePredictFunHouseCredentials();
const maxStake: number = pf.resolvePfHouseMaxStakeUsdt();
const pfConfigured: boolean = pf.isPredictFunHouseConfigured();
const removed: 0 = pf.resolvePfChangmenBuyFeeRateBps();
// @ts-expect-error Missing relayer credentials remain undefined.
const alwaysApi: pmEntry.PolymarketRelayerApiKeyAuth = pm.loadPolymarketRelayerApiKeyAuth();
// @ts-expect-error Missing relayer mode remains null.
const alwaysMode: pmEntry.PolymarketRelayerAuthMode = pm.getPolymarketRelayerAuthMode();
// @ts-expect-error Missing legacy credentials remain null.
const alwaysHouse: pfEntry.PredictFunHouseCredentials = pf.resolvePredictFunHouseCredentials();
// @ts-expect-error A legacy house account is optional even when its key exists.
const alwaysAccount: string = legacy!.predictAccount;
void [pmBoundary, pmReverse, pfBoundary, pfReverse, api, builder, mode, url, configured, pfUrl, pfKey, legacy, maxStake, pfConfigured, removed, alwaysApi, alwaysMode, alwaysHouse, alwaysAccount];
