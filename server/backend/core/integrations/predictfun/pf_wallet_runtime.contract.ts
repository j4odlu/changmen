import type * as entry from './pf_wallet_events.js';
import * as native from './pf_wallet_event_runtime.ts';
import type {PfWalletSettlementHint} from './pf_wallet_events_parse.js';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const hint: PfWalletSettlementHint | null = native.getHouseWalletSettlementHint(raw);
const waited: Promise<PfWalletSettlementHint | null> = native.waitForHouseWalletSettlementHint(raw,50);
const parsed: PfWalletSettlementHint | null = native._ingestWalletEventForTests(raw);
const started: void = native.ensureHouseWalletEventsStarted();
const reset: void = native._resetHouseWalletEventsForTests();
// @ts-expect-error Waiting for wallet events remains asynchronous.
const immediate: PfWalletSettlementHint | null = native.waitForHouseWalletSettlementHint(raw);
// @ts-expect-error The public timeout contract accepts milliseconds as a number.
native.waitForHouseWalletSettlementHint(raw,'50');
// @ts-expect-error Parsed settlement labels are constrained.
const invalid: PfWalletSettlementHint['settlement'] = 'FILLED';
void [boundary,reverse,hint,waited,parsed,started,reset,immediate,invalid];
