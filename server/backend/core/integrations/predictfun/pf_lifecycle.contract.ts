import type * as entry from './pf_lifecycle.js';
import * as native from './pf_order_lifecycle.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const internal: entry.InternalPfSellState = native.readInternalPfSellState(raw);
const visible: entry.UserPfSellState | undefined = native.toUserPfSellState(raw);
const ledger: entry.PfLedgerState = native.readPfLedgerState(raw);
const credit: number = native.readPfPendingCreditUsdt(raw);
const signed: boolean = native.isPfUserSignedOrder(raw);
const patch: entry.PfUserSignedPatch = native.pfUserSignedSavePatch(raw);
const blocked: boolean = native.isPfSellBlockedForSettle(raw);
const closing: boolean = native.isPfSellClosing(raw);
const terminal: boolean = native.isPfPositionTerminalForUser(raw);
const decision: entry.PfBuyForSellDecision = native.evaluatePfBuyForSell(raw);
if (decision.ok) {
  if (decision.action === 'sell') { const shares: number = decision.holdShares; const token: string = decision.tokenId; void [shares, token]; }
  else if (decision.action === 'resume_closing') { const hash: string = decision.sellHash; void hash; }
  else {
    // @ts-expect-error Credit recovery does not imply a new sell order or hold shares.
    const shares: number = decision.holdShares;
    void shares;
  }
} else { const message: string = decision.msg; void message; }
// @ts-expect-error Internal closing is folded before reaching user DTOs.
const exposed: entry.UserPfSellState = 'closing';
// @ts-expect-error Unknown or missing sell state remains undefined in user projections.
const alwaysVisible: entry.UserPfSellState = native.toUserPfSellState(null);
// @ts-expect-error A save patch can carry only the strict true marker.
const falsePatch: entry.PfUserSignedPatch = { pfUserSigned: false };
void [boundary, reverse, internal, visible, ledger, credit, signed, patch, blocked, closing, terminal, exposed, alwaysVisible, falsePatch];
