import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const p=vi.hoisted(()=>({get:vi.fn(),house:vi.fn(),start:vi.fn(),peek:vi.fn(),wait:vi.fn(),stub:vi.fn(),attach:vi.fn()}));
vi.mock('./pf_order_queries.ts',()=>({fetchPredictOrderByHash:p.get,fetchHousePredictOrderByHash:p.house,fetchPredictOrdersList:vi.fn()}));
vi.mock('./pf_wallet_events.js',()=>({ensureHouseWalletEventsStarted:p.start,getHouseWalletSettlementHint:p.peek,waitForHouseWalletSettlementHint:p.wait,officialStubFromWalletHint:p.stub,attachWalletFeeToOfficial:p.attach}));
import {attachWalletFeeToOfficial,officialStubFromWalletHint} from './pf_wallet_events_parse.js';
import * as orders from './pf_orders.js';
const filled={status:'FILLED',amountFilled:'10',pfExecutedValueWei:'5000000000000000000',pfWalletFee:{amountWei:'1',type:'COLLATERAL'}};
const rejected={orderHash:'hash',settlement:'unfilled',type:'orderCancelled'};
beforeEach(()=>{vi.resetAllMocks();vi.useFakeTimers();vi.setSystemTime(0);p.peek.mockReturnValue(null);p.wait.mockReturnValue(new Promise(()=>{}));p.get.mockResolvedValue(null);p.house.mockResolvedValue(null);p.stub.mockImplementation(officialStubFromWalletHint);p.attach.mockImplementation(attachWalletFeeToOfficial);});
afterEach(()=>{vi.clearAllTimers();vi.useRealTimers();});
describe('PF order confirmation characterization',()=>{
  it.each([undefined,null,'',' '])('blank identifiers avoid house wallet startup: %s',async hash=>{
    expect(await orders.waitForHouseOrderTerminal(hash)).toBeNull();expect(await orders.fetchHousePredictOrderResolved(hash)).toBeNull();expect(p.start).not.toHaveBeenCalled();
  });
  it.each([undefined,null,'',' '])('blank user JWT skips REST polling: %s',async jwt=>{
    expect(await orders.waitForPredictOrderTerminal('hash',jwt)).toBeNull();expect(p.get).not.toHaveBeenCalled();
  });
  it.each(['FILLED','CANCELLED','EXPIRED','INVALIDATED',' filled '])('user polling stops at terminal status: %s',async status=>{
    const official={status};p.get.mockResolvedValue(official);expect(await orders.waitForPredictOrderTerminal(' hash ',' jwt ')).toBe(official);expect(p.get).toHaveBeenCalledOnce();expect(p.get).toHaveBeenCalledWith('hash','jwt');expect(p.start).not.toHaveBeenCalled();
  });
  it.each([[1,1],[2,2],[2.5,3],[0,25],[-1,1],['3',3]])('user polling retains attempts coercion %s',async(attempts,count)=>{
    const last={status:'OPEN'};p.get.mockResolvedValue(last);const result=orders.waitForPredictOrderTerminal('hash','jwt',{attempts,intervalMs:1});await vi.runAllTimersAsync();expect(await result).toBe(last);expect(p.get).toHaveBeenCalledTimes(count);expect(Date.now()).toBe((count-1)*50);
  });
  it.each([[0,300],[-1,50],[1,50],[75,75],['80',80]])('user polling retains interval coercion %s',async(intervalMs,delay)=>{
    p.get.mockResolvedValueOnce({status:'OPEN'}).mockResolvedValueOnce(filled);const result=orders.waitForPredictOrderTerminal('hash','jwt',{attempts:2,intervalMs});await vi.runAllTimersAsync();expect(await result).toBe(filled);expect(Date.now()).toBe(delay);
  });
  it('wallet-first rejection skips REST when a stub exists',async()=>{
    p.peek.mockReturnValue(rejected);const result=await orders.fetchHousePredictOrderResolved('hash');expect(result.status).toBe('CANCELLED');expect(p.house).not.toHaveBeenCalled();
  });
  it.each(['FILLED','OPEN'])('wallet fill keeps REST priority and fallback: %s',async status=>{
    const hint={orderHash:'hash',settlement:'filled',type:'orderTransactionSuccess',executedSizeWei:'10',feeAmountWei:'1',feeType:'SHARES'};p.peek.mockReturnValue(hint);const official={status};p.house.mockResolvedValue(official);const result=await orders.fetchHousePredictOrderResolved('hash');expect(p.house).toHaveBeenCalledOnce();if(status==='FILLED'){expect(result.status).toBe('FILLED');expect(result.pfWalletFee.amountWei).toBe('1');}else expect(result.pfWalletEvent).toBe('orderTransactionSuccess');
  });
  it('checks REST API id and typed-data hash when the requested key has no hint',async()=>{
    p.house.mockResolvedValue({status:'OPEN',id:'api',order:{hash:'typed'}});expect((await orders.fetchHousePredictOrderResolved('requested')).status).toBe('OPEN');expect(p.peek.mock.calls.map(([key])=>key)).toEqual(['requested','requested','api','typed']);
  });
  it('uses a late rejected wallet stub without a second REST request',async()=>{
    p.house.mockImplementation(async()=>{p.peek.mockReturnValue(rejected);return{status:'OPEN'};});expect((await orders.fetchHousePredictOrderResolved('hash')).status).toBe('CANCELLED');expect(p.house).toHaveBeenCalledOnce();
  });
  it('prefers an injected fetch function over the default house query',async()=>{
    const fetchOrder=vi.fn(async()=>filled);expect(await orders.fetchHousePredictOrderResolved('hash',{fetchOrder})).toBe(filled);expect(fetchOrder).toHaveBeenCalledWith('hash');expect(p.house).not.toHaveBeenCalled();
  });
  it.each([undefined,null,0,-1,'bad'])('fee-rate bypass returns original nullish value: %s',async feeRateBps=>{
    for(const official of [null,undefined,false,0,filled])expect(await orders.awaitHouseOrderFee(official,'',{feeRateBps})).toBe(official??null);expect(p.start).not.toHaveBeenCalled();
  });
  it('existing fee signal bypasses hash validation and wallet startup',async()=>{
    expect(await orders.awaitHouseOrderFee(filled,'',{feeRateBps:100})).toBe(filled);expect(p.start).not.toHaveBeenCalled();
  });
  it('a missing fee with blank hash retains the original failure',async()=>{
    await expect(orders.awaitHouseOrderFee({status:'FILLED'},' ',{feeRateBps:100})).rejects.toThrow('卖出确认失败，请稍后重试');expect(p.start).not.toHaveBeenCalled();
  });
  it('missing fee retains the 1000ms minimum and rejects at the deadline',async()=>{
    const result=orders.awaitHouseOrderFee({status:'FILLED'},'hash',{feeRateBps:100,timeoutMs:1});const checked=expect(result).rejects.toThrow('卖出确认超时，请稍后重试');await vi.runAllTimersAsync();await checked;expect(Date.now()).toBe(1000);expect(p.peek).toHaveBeenCalledTimes(4);
  });
  it('accepts a wallet fee arriving on the next 300ms check',async()=>{
    const hint={orderHash:'hash',settlement:'filled',feeAmountWei:'1',feeType:'COLLATERAL'};p.peek.mockReturnValueOnce(null).mockReturnValue(hint);const result=orders.awaitHouseOrderFee({status:'FILLED'},'hash',{feeRateBps:100});await vi.runAllTimersAsync();expect((await result).pfWalletFee.amountWei).toBe('1');expect(Date.now()).toBe(300);
  });
  it('checks the official API id while waiting for a fee',async()=>{
    p.peek.mockImplementation(key=>key==='api'?{feeAmountWei:'1',feeType:'COLLATERAL'}:null);expect((await orders.awaitHouseOrderFee({id:'api'},'hash',{feeRateBps:100})).pfWalletFee.amountWei).toBe('1');expect(p.peek.mock.calls.map(([key])=>key)).toEqual(['hash','api']);
  });
  it('house terminal polling returns ready REST fill without additional wallet wait',async()=>{
    p.house.mockResolvedValue(filled);expect(await orders.waitForHouseOrderTerminal('hash',{attempts:2,intervalMs:50})).toBe(filled);expect(p.wait).toHaveBeenCalledTimes(1);expect(p.wait).toHaveBeenCalledWith('hash',100);expect(Date.now()).toBe(0);
  });
  it('house polling can return a rejected wallet stub before querying REST',async()=>{
    p.peek.mockReturnValue(rejected);expect((await orders.waitForHouseOrderTerminal('hash')).status).toBe('CANCELLED');expect(p.house).not.toHaveBeenCalled();
  });
  it('late fee finalization caps its extra wait at 1200ms',async()=>{
    const official={status:'FILLED'};p.house.mockResolvedValue(official);const result=orders.waitForHouseOrderTerminal('hash',{attempts:10,intervalMs:300});await vi.runAllTimersAsync();expect(await result).toBe(official);expect(p.wait.mock.calls).toEqual([['hash',3000],['hash',1200]]);expect(Date.now()).toBe(1200);
  });
  it('late fee finalization respects the remaining deadline below 1200ms',async()=>{
    const official={status:'FILLED'};p.house.mockResolvedValue(official);const result=orders.waitForHouseOrderTerminal('hash',{attempts:1,intervalMs:50});await vi.runAllTimersAsync();expect(await result).toBe(official);expect(p.wait.mock.calls).toEqual([['hash',50],['hash',50]]);expect(Date.now()).toBe(50);
  });
  it('wallet terminal arrival wakes the house poll before its interval',async()=>{
    p.house.mockResolvedValue({status:'OPEN'});p.wait.mockImplementation(()=>new Promise(resolve=>setTimeout(()=>resolve(rejected),10)));const result=orders.waitForHouseOrderTerminal('hash',{attempts:3,intervalMs:300});await vi.advanceTimersByTimeAsync(10);expect((await result).status).toBe('CANCELLED');expect(Date.now()).toBe(10);expect(p.house).toHaveBeenCalledOnce();
  });
  it('after the last attempt the poll still waits for the remaining hint window',async()=>{
    const official={status:'OPEN'};p.house.mockResolvedValue(official);const result=orders.waitForHouseOrderTerminal('hash',{attempts:1,intervalMs:50});await vi.runAllTimersAsync();expect(await result).toBe(official);expect(Date.now()).toBe(50);
  });
  it.each(['user','resolved','house'])('preserves %s fetch rejection identity',async kind=>{
    const failure=Error('fetch');p.get.mockRejectedValue(failure);p.house.mockRejectedValue(failure);const operation=kind==='user'?orders.waitForPredictOrderTerminal('hash','jwt'):kind==='resolved'?orders.fetchHousePredictOrderResolved('hash'):orders.waitForHouseOrderTerminal('hash');await expect(operation).rejects.toBe(failure);
  });
});
