import type { IncomingMessage, ServerResponse } from "node:http";

/** Source values retain the route's existing String/Number coercion. */
export interface WalletIdentityAccountSource {
  accountId?: unknown;
  provider?: unknown;
  token?: unknown;
}
export interface WalletIdentityAddressConfig {
  walletAddress?: unknown;
  address?: unknown;
}
export interface PublicWalletIdentityAccount {
  accountId: number;
  walletAddress: string;
}
export interface PublicWalletIdentity {
  userId: string;
  loginEpoch: string;
  accounts: PublicWalletIdentityAccount[];
}

export function tryPmWalletIdentity(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
