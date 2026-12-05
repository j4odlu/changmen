import { post, unwrap } from "@/api/client";

export async function getMoneyLogEvidence(logId: number, admin = false) {
  return unwrap(await post<string | null>(admin ? "Client_AdminMoneyLogEvidence" : "Client_GetMoneyLogEvidence", { logId }));
}
