import {beforeEach, describe, expect, it, vi} from 'vitest';
const p=vi.hoisted(()=>({user:vi.fn(),house:vi.fn(),save:vi.fn()}));
vi.mock('./pf_orders.js',async importOriginal=>({...await importOriginal(),fetchPredictOrderByHash:p.user,fetchHousePredictOrderResolved:p.house}));
vi.mock('../../account/order_store.js',()=>({saveOrder:p.save}));
vi.mock('../../account/account_store.js',()=>({adjustPfSellProceedsAfterFee(){throw Error('Unexpected account write');}}));
vi.mock('./pf_player_account.js',()=>({loadPfOrdersStrict(){throw Error('Unexpected DB read');},applyPendingPfLedgerCredit(){throw Error('Unexpected credit');},publishPfBalanceKnown(){throw Error('Unexpected cache publication');}}));
vi.mock('./pf_order_service.js',()=>({withHouseOrderLock(){throw Error('Unexpected lock');}}));
vi.mock('./house_credentials.js',()=>({resolvePredictFunApiBase(){throw Error('Unexpected config read');},resolvePredictFunHouseCredentials(){throw Error('Unexpected credential read');},resolvePfChangmenBuyFeeRateBps(){throw Error('Unexpected fee config');},resolvePfChangmenSellFeeRateBps(){throw Error('Unexpected fee config');}}));
import {lookupOfficialOrder} from './pf_sync_official.js';
import {upsertPfServerOrder} from './pf_server_order.js';
beforeEach(()=>{for(const port of Object.values(p))port.mockReset();p.user.mockResolvedValue(null);p.house.mockResolvedValue(null);p.save.mockResolvedValue(true);});
describe('PF official lookup characterization',()=>{
  it('uses the trimmed user JWT and returns the exact official response',async()=>{
    const response={status:'OPEN'},row=Object.freeze({pfOrderHash:' hash ',pfApiOrderId:'api',pfUserSigned:true});p.user.mockResolvedValue(response);
    expect(await lookupOfficialOrder(row,'fallback',{jwt:' token '})).toBe(response);expect(p.user).toHaveBeenCalledWith('hash','token');expect(p.house).not.toHaveBeenCalled();
  });
  it.each(['closing',' CLOSING ','CLOSING','closed','open','',null,undefined])('selects the closing sell hash using existing normalization: %s',async state=>{
    await lookupOfficialOrder({pfOrderHash:'buy',pfSellState:state,pfSellOrderId:' sell '},'fallback',{jwt:'token'});
    expect(p.user.mock.calls[0]).toEqual([typeof state==='string'&&state.trim().toLowerCase()==='closing'?'sell':'buy','token']);
  });
  it('accepts the existing uppercase state and sell-hash aliases',async()=>{
    await lookupOfficialOrder({PfSellState:' CLOSING ',PfSellOrderId:' sell ',pfOrderHash:'buy'},'fallback',{jwt:'token'});expect(p.user).toHaveBeenCalledWith('sell','token');
  });
  it('keeps nullish alias precedence for an explicitly empty lower-case state/hash',async()=>{
    await lookupOfficialOrder({pfSellState:'',PfSellState:'closing',pfSellOrderId:'',PfSellOrderId:'sell',pfOrderHash:'buy'},'fallback',{jwt:'token'});expect(p.user).toHaveBeenCalledWith('buy','token');
  });
  it.each(['user','house'])('falls back to the stored API ID only after an empty %s result',async mode=>{
    const response={id:'api'};p[mode].mockResolvedValueOnce(null).mockResolvedValueOnce(response);
    expect(await lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:' api '},'fallback',mode==='user'?{jwt:'token'}:{})).toBe(response);
    expect(p[mode].mock.calls.map(args=>args[0])).toEqual(['hash','api']);expect(p[mode==='user'?'house':'user']).not.toHaveBeenCalled();
  });
  it.each([null,undefined,false,0,'',NaN])('preserves falsey upstream results and still attempts the API ID: %s',async empty=>{
    p.user.mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);expect(await lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:'api'},'',{jwt:'token'})).toBe(empty);expect(p.user).toHaveBeenCalledTimes(2);
  });
  it.each([{},[],true,1,'official'])('short-circuits on truthy upstream payloads without validation: %s',async response=>{
    p.house.mockResolvedValue(response);expect(await lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:'api'})).toBe(response);expect(p.house).toHaveBeenCalledOnce();
  });
  it.each(['hash',' hash ','',null,undefined])('does not retry the same or blank API ID: %s',async apiId=>{
    await lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:apiId},'',{jwt:'token'});expect(p.user).toHaveBeenCalledOnce();
  });
  it.each([undefined,null,false,0,1,Symbol.for('raw-id')])('passes a missing-row fallback ID through without new coercion: %s',async orderId=>{
    await lookupOfficialOrder(null,orderId,{jwt:'token'});expect(p.user).toHaveBeenCalledWith(orderId,'token');
  });
  it('keeps strict API-ID comparison against an uncoerced numeric fallback',async()=>{
    await lookupOfficialOrder({pfOrderHash:'',pfApiOrderId:'1'},1,{jwt:'token'});expect(p.user.mock.calls.map(args=>args[0])).toEqual([1,'1']);
  });
  it.each([{pfUserSigned:true},{PfUserSigned:true},{pfUserSigned:false,PfUserSigned:true}])('does not query house identity for a self-signed row without JWT: %s',async row=>{
    expect(await lookupOfficialOrder({...row,pfOrderHash:'hash',pfApiOrderId:'api'})).toBeNull();expect(p.house).not.toHaveBeenCalled();expect(p.user).not.toHaveBeenCalled();
  });
  it.each(['true',1,{},false,null,undefined])('retains strict true-only self-signing markers: %s',async value=>{
    await lookupOfficialOrder({pfUserSigned:value,pfOrderHash:'hash'});expect(p.house).toHaveBeenCalledWith('hash');
  });
  it.each([undefined,null,{},false,0,'raw',{jwt:''},{jwt:'  '}])('keeps default and falsey JWT handling: %s',async opts=>{
    await lookupOfficialOrder({pfOrderHash:'hash'},'',opts);expect(p.house).toHaveBeenCalledWith('hash');expect(p.user).not.toHaveBeenCalled();
  });
  it.each(['user','house'])('propagates a %s query failure without starting fallback',async mode=>{
    const failure=Error(mode);p[mode].mockRejectedValue(failure);await expect(lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:'api'},'',mode==='user'?{jwt:'token'}:{})).rejects.toBe(failure);expect(p[mode]).toHaveBeenCalledOnce();
  });
  it('waits for the first query before trying the API ID',async()=>{
    let release;p.user.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=lookupOfficialOrder({pfOrderHash:'hash',pfApiOrderId:'api'},'',{jwt:'token'});expect(p.user).toHaveBeenCalledOnce();release(null);await pending;expect(p.user).toHaveBeenCalledTimes(2);
  });
  it('preserves initial JWT/state/hash getter order before the first request',async()=>{
    const trace=[],row={get pfSellState(){trace.push('state');return 'closing';},get pfSellOrderId(){trace.push('sell');return 'hash';}};
    p.user.mockImplementation(async()=>{trace.push('fetch');return {};});await lookupOfficialOrder(row,'fallback',{get jwt(){trace.push('jwt');return 'token';}});expect(trace).toEqual(['jwt','state','sell','fetch']);
  });
  it('propagates input coercion errors before either query',async()=>{
    const failure=Error('coercion');await expect(lookupOfficialOrder({},'fallback',{jwt:{toString(){throw failure;}}})).rejects.toBe(failure);expect(p.user).not.toHaveBeenCalled();expect(p.house).not.toHaveBeenCalled();
  });
});
describe('PF server-only persistence boundary characterization',()=>{
  it('passes owner, player, batch and its references unchanged to the unified order service',async()=>{
    const player={},owner={},batch=Object.freeze([Object.freeze({orderId:'buy',pfUserSigned:true,pfHoldShares:4})]);await upsertPfServerOrder(player,batch,owner);expect(p.save).toHaveBeenCalledWith(player,batch,owner,'PredictFun');expect(p.save.mock.calls[0][1]).toBe(batch);
  });
  it.each([true,false,undefined,null,0,'raw',{}])('returns the exact delegated result, including failed saves: %s',async value=>{
    p.save.mockResolvedValue(value);expect(await upsertPfServerOrder()).toBe(value);expect(p.save).toHaveBeenCalledOnce();
  });
  it.each([undefined,null,[],{},false,'raw'])('adds no new skip or normalization for batch %s',async batch=>{
    await upsertPfServerOrder(0,batch,null);expect(p.save).toHaveBeenCalledWith(0,batch,null,'PredictFun');
  });
  it('awaits delegated persistence before resolving',async()=>{
    let release,settled=false;p.save.mockReturnValue(new Promise(resolve=>{release=resolve;}));const pending=upsertPfServerOrder(7,[],'owner').then(value=>{settled=true;return value;});await Promise.resolve();expect(settled).toBe(false);release(false);expect(await pending).toBe(false);
  });
  it.each([Error('save'),null,'raw failure',0])('propagates the exact asynchronous save rejection: %s',async failure=>{
    p.save.mockRejectedValue(failure);await expect(upsertPfServerOrder(7,[],'owner')).rejects.toBe(failure);
  });
  it('preserves an asynchronous rejection for a synchronous delegated throw',async()=>{
    const failure=Error('sync');p.save.mockImplementation(()=>{throw failure;});let pending;expect(()=>{pending=upsertPfServerOrder(7,[],'owner');}).not.toThrow();await expect(pending).rejects.toBe(failure);
  });
});
