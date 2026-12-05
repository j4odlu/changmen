import {beforeEach, describe, expect, it, vi} from 'vitest';
const p = vi.hoisted(() => ({read: vi.fn(), credit: vi.fn(), sell: vi.fn(), lock: vi.fn(), trace: []}));
vi.mock('./pf_player_account.js', () => ({loadPfOrdersStrict: p.read, retryPendingPfLedgerCredits: p.credit}));
vi.mock('./pf_exec_sell.js', () => ({executePfSellInLock: p.sell}));
vi.mock('./pf_order_service.js', () => ({withHouseOrderLock: p.lock}));
import {listPfStuckOrdersForPlayer as list, recoverPfStuckOrdersForPlayer as recover} from './pf_recover_stuck.js';
beforeEach(() => {
  for (const key of ['read', 'credit', 'sell', 'lock']) p[key].mockReset();
  p.trace.length = 0;
  p.read.mockImplementation(async () => {p.trace.push('read'); return [];});
  p.credit.mockImplementation(async () => {p.trace.push('credit'); return {creditedCount: 1, creditedUsdt: 2};});
  p.lock.mockImplementation(async fn => {p.trace.push('lock'); try {return await fn();} finally {p.trace.push('unlock');}});
  p.sell.mockImplementation(async input => {p.trace.push(['sell', input.buyOrderId]); return input;});
});
describe('PF stuck recovery characterization', () => {
  it('retries credit before the strict read and returns the exact credit/info references', async () => {
    const pending = {creditedCount: 1, creditedUsdt: 3}, info = {raw: true}, player = {}, owner = {};
    p.credit.mockImplementation(async () => {p.trace.push('credit'); return pending;});
    p.read.mockImplementation(async () => {p.trace.push('read'); return [{orderId: ' first ', pfSellState: 'closing'}];});
    p.sell.mockImplementation(async input => {p.trace.push(['sell', input.buyOrderId]); return info;});
    const out = await recover(player, owner);
    expect(p.trace).toEqual(['credit', 'read', 'lock', ['sell', 'first'], 'unlock']);
    expect(p.read).toHaveBeenCalledWith(player, owner); expect(p.credit).toHaveBeenCalledWith(player, owner);
    expect(p.sell).toHaveBeenCalledWith({playerId: player, userId: owner, buyOrderId: 'first'});
    expect(out.pendingCredit).toBe(pending); expect(out.closing[0].info).toBe(info);
  });
  it.each(['credit', 'read'])('propagates %s failure without selling', async stage => {
    const failure = Error(stage); p[stage].mockRejectedValue(failure);
    await expect(recover(7, 'owner')).rejects.toBe(failure);
    expect(p.sell).not.toHaveBeenCalled(); expect(p.lock).not.toHaveBeenCalled();
    if (stage === 'credit') expect(p.read).not.toHaveBeenCalled();
  });
  it('waits for the credit retry before reading', async () => {
    let release; p.credit.mockReturnValue(new Promise(resolve => {release = resolve;}));
    const pending = recover(7, 'owner'); expect(p.read).not.toHaveBeenCalled();
    release({creditedCount: 0, creditedUsdt: 0}); await pending; expect(p.read).toHaveBeenCalledOnce();
  });
  it('lists without credit retries, locks or sells, allowing a row in both arrays', async () => {
    p.read.mockResolvedValue([{orderId: 'both', pfLedgerState: 'PENDING_CREDIT', pfSellState: 'closing', pfPendingCreditUsdt: '3', pfHoldShares: '4', status: false, Status: 'upper'}]);
    const out = await list(7, 'owner'); expect(out.pendingCredit[0]).toEqual({orderId: 'both', pfSellState: 'closing', pfPendingCreditUsdt: '3', status: false});
    expect(out.closing[0]).toEqual({orderId: 'both', pfSellOrderId: undefined, pfHoldShares: '4', status: false});
    expect(p.credit).not.toHaveBeenCalled(); expect(p.lock).not.toHaveBeenCalled(); expect(p.sell).not.toHaveBeenCalled();
  });
  it.each([undefined, null, '', ' ', ' pending_credit ', 'credited', 'PENDING_CREDIT', 'pending_credit', false, 0])('keeps ledger lowercase matching without trimming: %s', async state => {
    p.read.mockResolvedValue([{orderId: 'x', pfLedgerState: state}]);
    const out = await list(7, 'owner'); expect(out.pendingCredit).toHaveLength(['PENDING_CREDIT', 'pending_credit'].includes(state) ? 1 : 0);
  });
  it('does not add a listing fallback to uppercase ledger field', async () => {
    p.read.mockResolvedValue([{orderId: 'x', PfLedgerState: 'pending_credit'}]); expect((await list()).pendingCredit).toEqual([]);
  });
  it.each(['closing', ' CLOSING ', 'CLOSING', 'closed', 'open', '', undefined])('uses the existing closing predicate: %s', async state => {
    p.read.mockResolvedValue([{orderId: 'x', pfSellState: state}]); const out = await recover();
    expect(out.closing).toHaveLength(typeof state === 'string' && state.trim().toLowerCase() === 'closing' ? 1 : 0);
  });
  it.each([undefined, null, '', 0, false, 'lower'])('uses nullish-only status fallback: %s', async status => {
    p.read.mockResolvedValue([{orderId: 'x', pfLedgerState: 'pending_credit', pfSellState: 'closing', status, Status: 'upper'}]);
    const out = await list(); expect(out.pendingCredit[0].status).toBe(status ?? 'upper'); expect(out.closing[0].status).toBe(status ?? 'upper');
  });
  it('retains missing-key errors and duplicates in source order', async () => {
    p.read.mockResolvedValue([{pfSellState: 'closing'}, {orderId: 'a', pfSellState: 'closing'}, {OrderID: 'a', PfSellState: 'closing'}]);
    const out = await recover(); expect(out.closing.map(row => [row.buyOrderId, row.ok])).toEqual([['', false], ['a', true], ['a', true]]);
    expect(out.closing[0].msg).toBe('买单缺 orderId'); expect(p.lock).toHaveBeenCalledTimes(2); expect(p.sell).toHaveBeenCalledTimes(2);
  });
  it.each([Error('sell failure'), 'raw failure', null, 0, false, {toString: () => 'custom failure'}])('keeps each sell failure local and continues: %s', async failure => {
    p.read.mockResolvedValue([{orderId: 'a', pfSellState: 'closing'}, {orderId: 'b', pfSellState: 'closing'}]); p.sell.mockRejectedValueOnce(failure);
    const out = await recover(); expect(out.closing[0]).toEqual({buyOrderId: 'a', ok: false, msg: failure instanceof Error ? failure.message : String(failure)});
    expect(out.closing[1].ok).toBe(true); expect(p.sell).toHaveBeenCalledTimes(2);
  });
  it('records a lock failure without executing that sell and continues', async () => {
    p.read.mockResolvedValue([{orderId: 'a', pfSellState: 'closing'}, {orderId: 'b', pfSellState: 'closing'}]); p.lock.mockRejectedValueOnce(Error('lock'));
    const out = await recover(); expect(out.closing[0].msg).toBe('lock'); expect(out.closing[1].ok).toBe(true); expect(p.sell).toHaveBeenCalledOnce();
  });
  it('awaits each sell and lock before starting the next', async () => {
    let release; p.read.mockResolvedValue([{orderId: 'a', pfSellState: 'closing'}, {orderId: 'b', pfSellState: 'closing'}]);
    p.sell.mockImplementationOnce(() => new Promise(resolve => {release = resolve;})); const pending = recover();
    await vi.waitFor(() => expect(p.sell).toHaveBeenCalledOnce()); expect(p.lock).toHaveBeenCalledOnce();
    release('first'); const out = await pending; expect(out.closing[0].info).toBe('first'); expect(p.sell).toHaveBeenCalledTimes(2);
  });
  it('propagates key getter failures outside the per-sell catch', async () => {
    const failure = Error('key'); p.read.mockResolvedValue([{pfSellState: 'closing', get orderId() {throw failure;}}]);
    await expect(recover()).rejects.toBe(failure); expect(p.lock).not.toHaveBeenCalled();
  });
  it('propagates a failing error string conversion instead of continuing', async () => {
    const failure = Error('coercion'); p.read.mockResolvedValue([{orderId: 'a', pfSellState: 'closing'}, {orderId: 'b', pfSellState: 'closing'}]);
    p.sell.mockRejectedValueOnce({toString() {throw failure;}}); await expect(recover()).rejects.toBe(failure); expect(p.sell).toHaveBeenCalledOnce();
  });
  it('propagates listing strict-read failure without retrying', async () => {
    const failure = Error('read'); p.read.mockRejectedValue(failure); await expect(list()).rejects.toBe(failure); expect(p.read).toHaveBeenCalledOnce(); expect(p.credit).not.toHaveBeenCalled();
  });
  it.each([undefined, null, false, 0, {}, 'bad'])('does not reinterpret malformed strict-read results: %s', async rows => {
    p.read.mockResolvedValue(rows); await expect(list()).rejects.toBeInstanceOf(TypeError); await expect(recover()).rejects.toBeInstanceOf(TypeError); expect(p.sell).not.toHaveBeenCalled();
  });
  it('completes pending-credit listing before evaluating closing fields', async () => {
    const trace = []; p.read.mockResolvedValue([{orderId: 'x', get pfLedgerState() {trace.push('ledger'); return 'pending_credit';}, get pfSellState() {trace.push('sell'); return 'closing';}}]);
    await list(); expect(trace).toEqual(['ledger', 'sell', 'sell']);
  });
});
