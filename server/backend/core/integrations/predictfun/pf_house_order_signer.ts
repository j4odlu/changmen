type HouseBuilderState = {
 Side: typeof import('@predictdotfun/sdk').Side;
 orderBuilder: Awaited<ReturnType<typeof import('@predictdotfun/sdk').OrderBuilder.make>>;
 maker: string; apiBase: string; signMessage: (message: string) => Promise<string>;
};
export type PreparedHouseSigner = Pick<HouseBuilderState, 'Side' | 'orderBuilder' | 'maker'> & {jwt: string};
import {fetchPredictFunHouseJwt} from './pf_auth.js';
import {ensureHouseApprovals} from './pf_house_approvals.js';
import {ensureHouseWalletEventsStarted} from './pf_wallet_events.js';
import {resolvePredictFunApiBase, resolvePredictFunHouseCredentials} from './house_credentials.js';
import {resolvePredictChainId} from './pf_order_preparation.ts';

async function loadPredictSdk() {
  const [sdk, ethers] = await Promise.all([
    import("@predictdotfun/sdk"),
    import("ethers"),
  ]);
  return { sdk, ethers };
}

/** 进程内缓存 OrderBuilder（make 很慢）；JWT 仍走 pf_auth 短缓存 */
let houseBuilderCache: HouseBuilderState | null = null;

/** @internal 单测 */
export function _resetHouseSignerCacheForTests(): void {
  houseBuilderCache = null;
}

async function ensureHouseBuilder(): Promise<HouseBuilderState> {
  if (houseBuilderCache)
    return houseBuilderCache;

  const credentials = resolvePredictFunHouseCredentials();
  if (!credentials?.privateKey)
    throw new Error("未配置 Predict.fun 运营主号（PREDICT_FUN_PRIVY_PRIVATE_KEY）");

  const { sdk, ethers } = await loadPredictSdk();
  const { Wallet } = ethers;
  const { OrderBuilder, ChainId, Side } = sdk;

  const apiBase = resolvePredictFunApiBase();
  const signer = new Wallet(credentials.privateKey);
  const predictAccount = String(credentials.predictAccount ?? "").trim();
  const chainId = resolvePredictChainId(apiBase) === 97
    ? ChainId.BnbTestnet
    : ChainId.BnbMainnet;
  const orderBuilder = predictAccount
    ? await OrderBuilder.make(chainId, signer as unknown as Parameters<typeof OrderBuilder.make>[1], { predictAccount })
    : await OrderBuilder.make(chainId, signer as unknown as Parameters<typeof OrderBuilder.make>[1]);

  await ensureHouseApprovals(orderBuilder);
  ensureHouseWalletEventsStarted();

  const maker = predictAccount || await signer.getAddress();
  const signMessage = async (message: string) => {
    if (predictAccount && typeof orderBuilder.signPredictAccountMessage === "function")
      return orderBuilder.signPredictAccountMessage(message);
    return signer.signMessage(message);
  };

  houseBuilderCache = { Side, orderBuilder, maker, apiBase, signMessage };
  console.info("[Pf_House] OrderBuilder ready");
  return houseBuilderCache;
}

async function prepareHouseSigner(): Promise<PreparedHouseSigner> {
  const built = await ensureHouseBuilder();
  const jwt = await fetchPredictFunHouseJwt({
    apiBase: built.apiBase,
    signer: built.maker,
    signMessage: built.signMessage,
  });
  return {
    Side: built.Side,
    orderBuilder: built.orderBuilder,
    maker: built.maker,
    jwt,
  };
}

export { prepareHouseSigner };
