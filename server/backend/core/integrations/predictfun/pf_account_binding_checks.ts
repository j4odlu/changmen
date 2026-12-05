import type { PfBindingPlayerInput, PfAccountBindingResult } from "./pf_account_bind.js";

type SignedBodyView = { data?: { order?: unknown } | null };


function normalizeEthAddress(value?: unknown): string {
  const s = String(value ?? "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(s))
    return "";
  return s.toLowerCase();
}


function predictAccountFromTokenJson(token?: unknown): string {
  if (token == null)
    return "";
  let obj = token;
  if (typeof token === "string") {
    const raw = token.trim();
    if (!raw)
      return "";
    try {
      obj = JSON.parse(raw);
    }
    catch {
      return normalizeEthAddress(raw);
    }
  }
  if (!obj || typeof obj !== "object")
    return "";
  return normalizeEthAddress(
    (obj as Record<string, unknown>).predictAccount ?? (obj as Record<string, unknown>).predict_account ?? (obj as Record<string, unknown>).walletAddress ?? (obj as Record<string, unknown>).address ?? "",
  );
}


/**
 * 从 players 行解析 Predict Account（venue_member_id 或 account_data.token）。
 * @param {{ venueMemberId?: string, accountData?: object }|null|undefined} player
 */
export function resolvePfPredictAccountAddress(player?: PfBindingPlayerInput | null): string {
  if (!player || typeof player !== "object")
    return "";
  const fromVenue = normalizeEthAddress(player.venueMemberId);
  if (fromVenue)
    return fromVenue;
  const data: Record<string, unknown> = player.accountData && typeof player.accountData === "object"
    ? player.accountData as Record<string, unknown>
    : {};
  const fromToken = predictAccountFromTokenJson(data.token ?? data.Token);
  if (fromToken)
    return fromToken;
  return normalizeEthAddress(data.predictAccount ?? data.predict_account ?? "");
}


/**
 * 校验已签单 maker（及可选 signer）与玩家 Predict Account 一致。
 * @returns {{ ok: true } | { ok: false, msg: string }}
 */
export function assertSignedOrderMatchesPredictAccount(createOrderBody?: unknown, predictAccount?: unknown): PfAccountBindingResult {
  const expected = normalizeEthAddress(predictAccount);
  if (!expected)
    return { ok: false, msg: "账号缺少 Predict Account（请重新保存智能钱包地址）" };

  const order = (createOrderBody as SignedBodyView | null | undefined)?.data?.order;
  if (!order || typeof order !== "object")
    return { ok: false, msg: "createOrderBody.data.order 必填" };

  const maker = normalizeEthAddress((order as Record<string, unknown>).maker);
  if (!maker)
    return { ok: false, msg: "已签单缺少 order.maker" };
  if (maker !== expected) {
    return {
      ok: false,
      msg: "已签单 maker 与账号 Predict Account 不一致（官网要求 maker=智能钱包）",
    };
  }

  const signer = normalizeEthAddress((order as Record<string, unknown>).signer);
  if (signer && signer !== expected) {
    return {
      ok: false,
      msg: "已签单 signer 与账号 Predict Account 不一致",
    };
  }

  return { ok: true };
}
