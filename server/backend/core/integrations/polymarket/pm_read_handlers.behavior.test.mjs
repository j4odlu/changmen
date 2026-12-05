import {beforeEach,expect,test,vi} from 'vitest';
vi.mock('./pm_account_context.ts',()=>({resolveOwnedPmAccount:vi.fn(),syncAccountRowInKv:vi.fn()}));
vi.mock('./clob_proxy.js',()=>({isAllowedPolymarketUrl:vi.fn(),executePolymarketHttpRequest:vi.fn(),pickPolymarketPolyHeaders:vi.fn(),PM_SUBMIT_ORDER_POST_TIMEOUT_MS:20000}));
vi.mock('./clob_l2.js',()=>({fetchPolymarketTradesSince:vi.fn(),fetchPolymarketTradesById:vi.fn()}));
import {resolveOwnedPmAccount as resolve} from './pm_account_context.ts';
import {executePolymarketHttpRequest as execute} from './clob_proxy.js';
import {fetchPolymarketTradesSince as since,fetchPolymarketTradesById as byId} from './clob_l2.js';
import {handlePmGetTrades as trades,handlePmGetOrder as order,handlePmGetOpenOrders as open} from './pm_read_handlers.ts';
let trace,account,tradeRows,response;
beforeEach(()=>{
  trace=[];account={token:'synthetic-token',gateway:'https://clob.polymarket.com/prefix///'};tradeRows=[{id:'synthetic-trade'}];response={status:200,text:'{"id":"synthetic-order"}'};
  resolve.mockReset().mockImplementation(async(...args)=>{trace.push(['resolve',...args]);return{ok:true,account};});
  since.mockReset().mockImplementation(async input=>{trace.push(['since',input]);return tradeRows;});
  byId.mockReset().mockImplementation(async input=>{trace.push(['byId',input]);return tradeRows;});
  execute.mockReset().mockImplementation(async input=>{trace.push(['execute',input]);return response;});
});
const handlers=[['trades',trades,{after:1}],['order',order,{orderId:'x'}],['open',open,{}]];
test.each(handlers)('%s ownership refusal preserves identity before other body getters',async(name,handler,fields)=>{
  const failure={ok:false,msg:'synthetic denied',extra:42};resolve.mockResolvedValueOnce(failure);const body={...fields,playerId:47,get id(){throw Error('must not read');},get orderId(){throw Error('must not read');}};expect(await handler(body,'user')).toBe(failure);expect(execute).not.toHaveBeenCalled();expect(since).not.toHaveBeenCalled();expect(byId).not.toHaveBeenCalled();
});
test.each(handlers)('%s resolve errors remain rejections outside read catch',async(name,handler,fields)=>{
  const error=Error('synthetic resolve');resolve.mockRejectedValueOnce(error);await expect(handler({...fields,playerId:47},'user')).rejects.toBe(error);
});
test.each(handlers)('%s awaits account resolution before request preparation',async(name,handler,fields)=>{
  let release;resolve.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));let read=false;const body={...fields,get playerId(){return 47;},get id(){read=true;return undefined;}};const pending=handler(body,'user');await Promise.resolve();expect(execute).not.toHaveBeenCalled();expect(since).not.toHaveBeenCalled();expect(read).toBe(false);release({ok:true,account});expect((await pending).ok).toBe(true);
});
test('trade id nullish precedence uses raw id zero and ignores invalid after',async()=>{
  const result=await trades({playerId:' 47 ',id:0,tradeId:'ignored',after:'bad'},'user');expect(result.info).toBe(tradeRows);expect(resolve).toHaveBeenCalledWith(' 47 ','user');expect(byId).toHaveBeenCalledWith({token:'synthetic-token',gateway:'https://clob.polymarket.com/prefix',tradeId:'0'});expect(since).not.toHaveBeenCalled();
});
test.each([[{tradeId:' x '},'x'],[{tradeID:' legacy '},'legacy'],[{id:null,tradeId:' next '},'next']])('trade aliases %j retain trim and priority',async(fields,expected)=>{
  await trades({playerId:47,...fields},'user');expect(byId.mock.calls[0][0].tradeId).toBe(expected);
});
test('empty primary trade id suppresses later aliases and uses after mode',async()=>{
  await trades({playerId:47,id:'',tradeId:'ignored',after:1},'user');expect(byId).not.toHaveBeenCalled();expect(since).toHaveBeenCalledOnce();
});
test.each([undefined,null,'','bad',0,-1,NaN,Infinity].map(value=>[value]))('after %s keeps existing validation after ownership',async after=>{
  expect(await trades({playerId:47,after},'user')).toEqual({ok:false,msg:'after 或 id 必填'});expect(resolve).toHaveBeenCalledOnce();expect(since).not.toHaveBeenCalled();
});
test.each([[undefined,30],[0,30],['bad',30],[-1,1],[Infinity,30],[-Infinity,1],[1.5,1.5],[31,30]])('maxPages %s keeps Number/default/clamp behavior',async(maxPages,expected)=>{
  expect((await trades({playerId:47,after:2.9,maxPages},'user')).info).toBe(tradeRows);expect(since).toHaveBeenCalledWith({token:'synthetic-token',gateway:'https://clob.polymarket.com/prefix',afterSec:2,maxPages:expected});
});
test('positive fractional after is validated before floor, retaining zero afterSec',async()=>{
  await trades({playerId:47,after:0.5},'user');expect(since.mock.calls[0][0].afterSec).toBe(0);
});
test('trade-id coercion errors remain outside catch while after coercion errors become read failures',async()=>{
  const error=Error('synthetic coercion');await expect(trades({playerId:47,id:{toString(){throw error;}}},'user')).rejects.toBe(error);
  expect(await trades({playerId:47,after:{valueOf(){throw error;}}},'user')).toEqual({ok:false,msg:error.message});
});
test.each([undefined,null,'',' ','\n'].map(value=>[value]))('empty order id %s is rejected after resolution',async orderId=>{
  expect(await order({playerId:47,orderId},'user')).toEqual({ok:false,msg:'orderId 必填'});expect(execute).not.toHaveBeenCalled();
});
test('order id is trimmed but not URL encoded and response is parsed',async()=>{
  expect(await order({playerId:47,orderId:' a/b?x=1 '},'user')).toEqual({ok:true,info:{id:'synthetic-order'}});
  expect(execute).toHaveBeenCalledWith({method:'GET',url:'https://clob.polymarket.com/prefix/data/order/a/b?x=1',l2Path:'/data/order/a/b?x=1',accountToken:'synthetic-token'});
});
test('open orders encode asset and preserve raw id spaces while signing only base path',async()=>{
  response={status:200,text:'[]'};expect(await open({playerId:47,assetId:' a/b + ',id:' id '},'user')).toEqual({ok:true,info:[]});expect(execute).toHaveBeenCalledWith({method:'GET',url:'https://clob.polymarket.com/prefix/data/orders?asset_id=a%2Fb+%2B&id=+id+',l2Path:'/data/orders',accountToken:'synthetic-token'});
});
test.each([[{assetId:'',tokenId:'ignored',id:0},''],[{tokenId:' legacy '},'?asset_id=legacy'],[{assetId:0,id:false},'?asset_id=0'],[{id:true},'?id=true']])('open-order aliases and truthiness %j retain query %s',async(fields,query)=>{
  await open({playerId:47,...fields},'user');expect(execute.mock.calls[0][0].url).toBe('https://clob.polymarket.com/prefix/data/orders'+query);
});
test('open-order gateway errors remain outside read catch',async()=>{
  const error=Error('synthetic gateway');account.gateway={toString(){throw error;}};await expect(open({playerId:47},'user')).rejects.toBe(error);
});
test.each([[400,400],['429',429],[503,503],[599,599],[600,undefined],[400.5,undefined]])('read status %s preserves error mapping',async(status,expected)=>{
  const error=Object.assign(Error('synthetic read'),{status});execute.mockRejectedValueOnce(error);expect(await order({playerId:47,orderId:'x'},'user')).toEqual({ok:false,msg:error.message,...(expected===undefined?{}:{upstreamStatus:expected})});
});
test.each([['byId',byId,{id:'x'}],['since',since,{after:1}]])('trade %s errors retain upstream status',async(name,port,fields)=>{
  port.mockRejectedValueOnce(Object.assign(Error('synthetic busy'),{status:429}));expect(await trades({playerId:47,...fields},'user')).toEqual({ok:false,msg:'synthetic busy',upstreamStatus:429});
});
test('non-JSON successful order response remains raw trimmed text',async()=>{
  response={status:200,text:' raw '};expect(await order({playerId:47,orderId:'x'},'user')).toEqual({ok:true,info:'raw'});
});
test('upstream order error retains status and truncates message',async()=>{
  response={status:503,text:'x'.repeat(180)};expect(await order({playerId:47,orderId:'x'},'user')).toEqual({ok:false,msg:'x'.repeat(160),upstreamStatus:503});
});
test('invalid successful JSON becomes existing read error response',async()=>{
  response={status:200,text:'{bad'};const result=await open({playerId:47},'user');expect(result.ok).toBe(false);expect(result.upstreamStatus).toBeUndefined();
});
test('trade read completion is awaited',async()=>{
  let release,done=false;byId.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=trades({playerId:47,id:'x'},'user').then(result=>{done=true;return result;});for(let i=0;i<10&&!release;i++)await Promise.resolve();expect(done).toBe(false);release(tradeRows);expect((await pending).info).toBe(tradeRows);
});
