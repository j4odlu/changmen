type HouseSessionBuilder = {
  orderBuilder: Awaited<ReturnType<typeof import('@predictdotfun/sdk').OrderBuilder.make>>;
  signer: import('ethers').Wallet;
  maker: string;
  predictAccount: string;
  apiBase: string;
};

/**
 * Predict.fun house JWT 会话（与下单共用 Privy EOA / Predict Account 签名）
 * @see https://dev.predict.fun/ts-how-to-authenticate-your-api-requests-663127m0
 *
 * JWT 命中 pf_auth 缓存时不调用 OrderBuilder.make（GetOrder 热路径）。
 */

import { fetchPredictFunHouseJwt } from "./pf_auth.js";
import {
  resolvePredictFunApiBase,
  resolvePredictFunHouseCredentials,
} from "./house_credentials.js";

async function loadPredictSdk() {
  const [sdk, ethers] = await Promise.all([
    import("@predictdotfun/sdk"),
    import("ethers"),
  ]);
  return { sdk, ethers };
}

function resolvePredictChainId(apiBase: unknown): 97 | 56 {
  return String(apiBase).includes("testnet") ? 97 : 56;
}

/** @type {Promise<{ orderBuilder: object, signer: object, maker: string, predictAccount: string, apiBase: string }>|null} */
let houseSessionBuilderPromise: Promise<HouseSessionBuilder> | null = null;

/** @internal 单测 */
export function _resetHouseSessionBuilderCacheForTests(): void {
  houseSessionBuilderPromise = null;
}

async function ensureHouseSessionBuilder(): Promise<HouseSessionBuilder> {
  if (houseSessionBuilderPromise)
    return houseSessionBuilderPromise;

  houseSessionBuilderPromise = (async () => {
    const credentials = resolvePredictFunHouseCredentials();
    if (!credentials?.privateKey)
      throw new Error("未配置 Predict.fun 运营主号（PREDICT_FUN_PRIVY_PRIVATE_KEY）");

    const { sdk, ethers } = await loadPredictSdk();
    const { Wallet } = ethers;
    const { OrderBuilder, ChainId } = sdk;

    const apiBase = resolvePredictFunApiBase();
    const signer = new Wallet(credentials.privateKey);
    const predictAccount = String(credentials.predictAccount ?? "").trim();
    const chainId = resolvePredictChainId(apiBase) === 97
      ? ChainId.BnbTestnet
      : ChainId.BnbMainnet;
    // SDK and backend resolve separate ethers declaration identities. Keep the original Wallet instance.
    const orderBuilder = predictAccount
      ? await OrderBuilder.make(chainId, signer as unknown as Parameters<typeof OrderBuilder.make>[1], { predictAccount })
      : await OrderBuilder.make(chainId, signer as unknown as Parameters<typeof OrderBuilder.make>[1]);

    const maker = predictAccount || await signer.getAddress();
    return { orderBuilder, signer, maker, predictAccount, apiBase };
  })();

  try {
    return await houseSessionBuilderPromise;
  }
  catch (err) {
    houseSessionBuilderPromise = null;
    throw err;
  }
}

/**
 * 取得 house JWT（缓存于 pf_auth）。
 * JWT 未过期时不触碰 OrderBuilder.make。
 * @returns {Promise<{ jwt: string, maker: string, apiBase: string }>}
 */
export async function fetchPredictFunHouseOrderJwt(): Promise<{jwt: string; maker: string; apiBase: string}> {
  const credentials = resolvePredictFunHouseCredentials();
  if (!credentials?.privateKey)
    throw new Error("未配置 Predict.fun 运营主号（PREDICT_FUN_PRIVY_PRIVATE_KEY）");

  const { ethers } = await loadPredictSdk();
  const { Wallet } = ethers;
  const apiBase = resolvePredictFunApiBase();
  const eoa = new Wallet(credentials.privateKey);
  const predictAccount = String(credentials.predictAccount ?? "").trim();
  const maker = predictAccount || await eoa.getAddress();

  const jwt = await fetchPredictFunHouseJwt({
    apiBase,
    signer: maker,
    signMessage: async (message) => {
      const built = await ensureHouseSessionBuilder();
      if (built.predictAccount && typeof built.orderBuilder.signPredictAccountMessage === "function")
        return built.orderBuilder.signPredictAccountMessage(message);
      return built.signer.signMessage(message);
    },
  });

  return { jwt, maker, apiBase };
}
