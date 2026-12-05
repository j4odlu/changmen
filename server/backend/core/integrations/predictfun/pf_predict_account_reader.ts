import * as sb from '@changmen/db';
import {resolvePfPredictAccountAddress} from './pf_account_binding_checks.ts';

export async function loadPfPlayerPredictAccount(playerId?: unknown): Promise<string> {
  const rows = await sb.fetchPlayersByIds([Number(playerId)]);
  const row = Array.isArray(rows) ? rows[0] : null;
  return resolvePfPredictAccountAddress(row);
}
