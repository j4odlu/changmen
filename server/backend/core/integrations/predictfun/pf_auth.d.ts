export interface PfHouseJwtRequest { apiBase?: unknown; signer?: unknown; signMessage?: (message: string) => unknown }
export declare function clearPredictFunHouseJwtCache(): void;
export declare function fetchPredictFunHouseJwt(input: PfHouseJwtRequest): Promise<string>;
