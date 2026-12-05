/**
 * 解析插件写入剪贴板的 Base64 凭证（对齐 AccountInfoView 粘贴逻辑）。
 */
export interface ClipboardCredentialInput {
  provider?: unknown;
  token?: unknown;
  referer?: unknown;
  userAgent?: unknown;
  gateways?: unknown;
  gateway?: unknown;
}

export interface ParsedClipboardCredential {
  provider: string;
  token: unknown;
  referer: unknown;
  userAgent: unknown;
  gateways: string[];
  gateway: string;
}

interface EncodedCredentialBody {
  provider: unknown;
  token: unknown;
  referer: unknown;
  gateway: unknown[];
  userAgent?: unknown;
}

export function parseClipboardCredential(text: unknown): ParsedClipboardCredential {
  if (!text || !String(text).trim()) {
    throw new Error("剪贴板为空");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(String(text).trim(), "base64").toString("utf8"));
  }
  catch (err) {
    throw new Error(`凭证解析失败: ${(err as { message?: unknown }).message}`);
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("凭证格式无效");
  }

  let gateways = (payload as Record<string, unknown>).gateway as string | string[] | undefined;
  if (typeof gateways === "string")
    gateways = [gateways];
  if (!Array.isArray(gateways))
    gateways = [];
  gateways = gateways.map(String).filter(Boolean);
  if (!gateways.length) {
    throw new Error("缺少 gateway");
  }
  if (!(payload as Record<string, unknown>).provider) {
    throw new Error("缺少 provider");
  }

  return {
    provider: String((payload as Record<string, unknown>).provider),
    token: (payload as Record<string, unknown>).token ?? "",
    referer: (payload as Record<string, unknown>).referer ?? "",
    userAgent: (payload as Record<string, unknown>).userAgent ?? "",
    gateways,
    gateway: gateways[0],
  };
}

export function encodeClipboardCredential(credential: ClipboardCredentialInput): string {
  const body: EncodedCredentialBody = {
    provider: credential.provider,
    token: credential.token,
    referer: credential.referer || "",
    gateway: Array.isArray(credential.gateways)
      ? credential.gateways
      : [credential.gateway].filter(Boolean),
  };
  if (credential.userAgent)
    body.userAgent = credential.userAgent;
  return Buffer.from(JSON.stringify(body), "utf8").toString("base64");
}
