export type { AccountTokenRow, PersistedApiCredentials, PolymarketPersistedToken, PersistDtoResult } from "./account_token_projection.ts";
import type { PersistDtoResult } from "./account_token_projection.ts";

export declare function polymarketTokenHasPrivateKeyMaterial(token: unknown): boolean;
export declare function toPolymarketPersistToken(token: unknown): string | undefined;
export declare function toPredictFunPersistToken(token: unknown): string | undefined;
export declare function enforcePolymarketPersistDto(accounts: unknown): PersistDtoResult;
export declare function projectPolymarketAccountTokens<T>(accounts: T): T;
export declare function projectPolymarketAccountRow<T>(row: T): T;
export declare const stripPolymarketPrivateKeyFromToken: typeof toPolymarketPersistToken;
export declare const stripPrivateKeyFromAccountRow: typeof projectPolymarketAccountRow;
export declare const stripPrivateKeysFromAccountList: typeof projectPolymarketAccountTokens;
