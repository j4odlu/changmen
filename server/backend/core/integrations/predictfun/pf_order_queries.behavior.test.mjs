import {beforeEach,describe,expect,it,vi} from 'vitest';
const port=vi.hoisted(()=>({get:vi.fn(),jwt:vi.fn()}));
vi.mock('./pf_api.js',()=>({predictFunGetAuth:port.get}));
vi.mock('./pf_house_session.js',()=>({fetchPredictFunHouseOrderJwt:port.jwt}));
vi.mock('./pf_wallet_events.js',()=>Object.fromEntries(['ensureHouseWalletEventsStarted','getHouseWalletSettlementHint','officialStubFromWalletHint','waitForHouseWalletSettlementHint','attachWalletFeeToOfficial'].map(name=>[name,vi.fn(()=>{throw Error('Unexpected wallet IO');})])));
import {fetchPredictOrderByHash,fetchPredictOrdersList,fetchHousePredictOrderByHash} from './pf_orders.js';
beforeEach(()=>{vi.resetAllMocks();port.get.mockResolvedValue({data:{id:'order'}});port.jwt.mockResolvedValue({jwt:'synthetic-jwt'});});
describe('PF read-only order query characterization',()=>{
  it.each([undefined,null,'','  ','\n'])('skips blank hash without HTTP: %s',async hash=>{
    expect(await fetchPredictOrderByHash(hash,'jwt')).toBeNull();expect(port.get).not.toHaveBeenCalled();
  });
  it.each([0,false,1n,' a/b ? ',{toString(){return 'custom';}}])('preserves hash conversion, encoding and JWT passthrough: %s',async hash=>{
    const jwt={raw:true};const response={id:'same'};port.get.mockResolvedValue({data:response});expect(await fetchPredictOrderByHash(hash,jwt)).toBe(response);expect(port.get).toHaveBeenCalledWith('/v1/orders/'+encodeURIComponent(String(hash).trim()),jwt);
  });
  it.each([undefined,null,false,0,'',[],{status:'OPEN'}])('preserves nullish data unwrapping: %s',async data=>{
    port.get.mockResolvedValue({data});expect(await fetchPredictOrderByHash('hash','jwt')).toBe(data??null);
  });
  it.each([404,'404',' 404 ',404n,{valueOf(){return 404;}}])('preserves numeric 404 classification: %s',async status=>{
    port.get.mockRejectedValue({status});expect(await fetchPredictOrderByHash('hash','jwt')).toBeNull();
  });
  it.each([undefined,null,0,400,500,'bad'])('preserves non-404 rejection identity: %s',async status=>{
    const failure={status};port.get.mockRejectedValue(failure);await expect(fetchPredictOrderByHash('hash')).rejects.toBe(failure);
  });
  it('preserves status getter failures while classifying an upstream error',async()=>{
    const failure=Error('status getter');port.get.mockRejectedValue({get status(){throw failure;}});await expect(fetchPredictOrderByHash('hash')).rejects.toBe(failure);
  });
  it('keeps hash conversion outside the HTTP catch',async()=>{
    const failure=Object.assign(Error('hash conversion'),{status:404});await expect(fetchPredictOrderByHash({toString(){throw failure;}})).rejects.toBe(failure);expect(port.get).not.toHaveBeenCalled();
  });
  it('keeps response data access inside the 404 catch',async()=>{
    port.get.mockResolvedValue({get data(){throw {status:404};}});expect(await fetchPredictOrderByHash('hash')).toBeNull();
  });
  it.each([{}, {status:'OPEN'}, {first:0}, {first:false}, {first:''}, {first:null}, {first:undefined}, {status:0,after:0}, {status:'FILLED',first:10,after:'a/b ?'}])('preserves pagination defaults and truthiness: %s',async query=>{
    const data=[];port.get.mockResolvedValue({data});expect(await fetchPredictOrdersList(query,'jwt')).toBe(data);const qs=new URLSearchParams(),{status,first='50',after}=query;if(status)qs.set('status',String(status));if(first)qs.set('first',String(first));if(after)qs.set('after',String(after));expect(port.get).toHaveBeenCalledWith(qs.toString()?'/v1/orders?'+qs:'/v1/orders','jwt');
  });
  it.each([undefined,null,false,0,'',{}, {length:1}])('list rejects non-array data without schema conversion: %s',async data=>{
    port.get.mockResolvedValue({data});expect(await fetchPredictOrdersList()).toEqual([]);
  });
  it('list reads data twice and returns the second value when the first is an array',async()=>{
    let reads=0;const second={raw:true};port.get.mockResolvedValue({get data(){return ++reads===1?[]:second;}});expect(await fetchPredictOrdersList()).toBe(second);expect(reads).toBe(2);
  });
  it('does not swallow list HTTP 404 errors',async()=>{
    const failure={status:404};port.get.mockRejectedValue(failure);await expect(fetchPredictOrdersList()).rejects.toBe(failure);
  });
  it('preserves null query destructuring failure',async()=>{
    await expect(fetchPredictOrdersList(null)).rejects.toThrow(TypeError);expect(port.get).not.toHaveBeenCalled();
  });
  it.each([undefined,null,'',' ','hash'])('house query obtains JWT before checking the hash: %s',async hash=>{
    const result=await fetchHousePredictOrderByHash(hash);expect(port.jwt).toHaveBeenCalledOnce();if(String(hash??'').trim()){expect(result).toEqual({id:'order'});expect(port.get).toHaveBeenCalledWith('/v1/orders/hash','synthetic-jwt');}else{expect(result).toBeNull();expect(port.get).not.toHaveBeenCalled();}
  });
  it('preserves JWT acquisition failure identity even for a blank hash',async()=>{
    const failure=Error('JWT');port.jwt.mockRejectedValue(failure);await expect(fetchHousePredictOrderByHash('')).rejects.toBe(failure);expect(port.get).not.toHaveBeenCalled();
  });
  it('uses the migrated query from the unchanged polling consumer',async()=>{
    const {waitForPredictOrderTerminal}=await import('./pf_orders.js');const official={status:'FILLED'};port.get.mockResolvedValue({data:official});expect(await waitForPredictOrderTerminal(' hash ',' jwt ',{attempts:2,intervalMs:1})).toBe(official);expect(port.get).toHaveBeenCalledOnce();expect(port.get).toHaveBeenCalledWith('/v1/orders/hash','jwt');
  });
});
