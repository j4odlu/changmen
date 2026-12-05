import type {PfWalletSettlementHint} from './pf_wallet_events_parse.js';
/** Existing JS wallet cache/transport boundary; WebSocket implementation is unchanged. */
export declare function getHouseWalletSettlementHint(orderHashOrId?: unknown): PfWalletSettlementHint | null;
export declare function waitForHouseWalletSettlementHint(orderHashOrId?: unknown, timeoutMs?: number): Promise<PfWalletSettlementHint | null>;
export declare function ensureHouseWalletEventsStarted(): void;
export {officialStubFromWalletHint, attachWalletFeeToOfficial} from './pf_wallet_events_parse.js';
export declare function _ingestWalletEventForTests(raw?: unknown): PfWalletSettlementHint | null;
export declare function _resetHouseWalletEventsForTests(): void;
