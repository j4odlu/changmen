import {beforeEach,expect,test,vi} from 'vitest';
vi.mock('../../account/player_ownership.js',()=>({assertPlayerOwnedByUser:vi.fn()}));
vi.mock('../../db/store.js',()=>({refreshAccountsFromRdsIfEmpty:vi.fn()}));
vi.mock('../../esport-api/store.js',()=>({default:{getAccountsForUser:vi.fn()}}));
vi.mock('./clob_proxy.js',()=>({isAllowedPolymarketUrl:vi.fn(),executePolymarketHttpRequest:vi.fn(),pickPolymarketPolyHeaders:vi.fn(),PM_SUBMIT_ORDER_POST_TIMEOUT_MS:20000}));
import {assertPlayerOwnedByUser as own} from '../../account/player_ownership.js';
import {refreshAccountsFromRdsIfEmpty as refresh} from '../../db/store.js';
import store from '../../esport-api/store.js';
import {executePolymarketHttpRequest as execute,pickPolymarketPolyHeaders as pick} from './clob_proxy.js';
import {handlePmHttpRequest as http,handlePmGetBook as book} from './pm_http_handlers.ts';
let trace,rows,result,selected;
beforeEach(()=>{
  trace=[];rows=[{accountId:47,provider:'polymarket',token:'synthetic-token'}];result={status:200,text:'{"ok":1}',timing:{authMs:0,upstreamMs:1}};selected=null;
  own.mockReset().mockImplementation(async(...args)=>{trace.push(['own',...args]);return{ok:true};});
  refresh.mockReset().mockImplementation(async(...args)=>{trace.push(['refresh',...args]);});
  store.getAccountsForUser.mockReset().mockImplementation((...args)=>{trace.push(['accounts',...args]);return rows;});
  pick.mockReset().mockImplementation(raw=>{trace.push(['pick',raw]);return selected;});
  execute.mockReset().mockImplementation(async input=>{trace.push(['execute',input]);return result;});
});
test.each([undefined,null,false,0,'',NaN].map(value=>[value]))('HTTP missing user %s returns before body access',async user=>{
  expect(await http(null,user)).toEqual({ok:false,msg:'请先登录'});expect(trace).toEqual([]);
});
test.each([undefined,null,'',' ','\n'].map(value=>[value]))('HTTP empty url %s is rejected before ports',async url=>{
  expect(await http({url},'user')).toEqual({ok:false,msg:'url 必填'});expect(trace).toEqual([]);
});
test('HTTP trims method/url/path while preserving raw account identifier',async()=>{
  expect((await http({method:' post ',url:' https://clob.polymarket.com/order ',l2Path:' /order ',playerId:' 47 ',body:' {"a":1} '},'user')).info).toBe(result);
  expect(trace.map(row=>row[0])).toEqual(['own','refresh','accounts','pick','execute']);expect(trace[0]).toEqual(['own',' 47 ','user']);
  expect(execute).toHaveBeenCalledWith({method:'POST',url:'https://clob.polymarket.com/order',l2Path:'/order',accountToken:'synthetic-token',polyHeaders:null,body:{a:1}});
});
test('HTTP returns ownership refusal identity without later reads',async()=>{
  const failure={ok:false,msg:'synthetic denied',extra:1};own.mockResolvedValueOnce(failure);expect(await http({url:'raw',l2Path:'/order',playerId:47},'user')).toBe(failure);expect(refresh).not.toHaveBeenCalled();expect(pick).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
});
test.each([0,'',null,undefined].map(value=>[value]))('HTTP falsy player %s bypasses account lookup and accepts caller headers',async playerId=>{
  selected={POLY_SIGNATURE:'caller'};await http({url:'raw',l2Path:'/order',playerId,polyHeaders:' {"POLY_SIGNATURE":"caller"} '},'user');expect(own).not.toHaveBeenCalled();expect(pick).toHaveBeenCalledWith({POLY_SIGNATURE:'caller'});expect(execute.mock.calls[0][0].accountToken).toBeUndefined();
});
test('HTTP player without L2 path bypasses ownership and still performs plain request',async()=>{
  await http({url:'raw',playerId:47},'user');expect(own).not.toHaveBeenCalled();expect(execute.mock.calls[0][0].l2Path).toBeUndefined();
});
test.each([undefined,null,false,0,''].map(value=>[value]))('HTTP account token %s keeps missing-token failure',async token=>{
  rows=[{accountId:47,provider:'polymarket',token}];expect(await http({url:'raw',l2Path:'/order',playerId:47},'user')).toEqual({ok:false,msg:'PM 账号不存在或缺少 token'});expect(pick).not.toHaveBeenCalled();
});
test('HTTP L2 path without account or selected headers is rejected before execute',async()=>{
  expect(await http({url:'raw',l2Path:'/order'},'user')).toEqual({ok:false,msg:'L2 请求需要 playerId 或 polyHeaders'});expect(execute).not.toHaveBeenCalled();
});
test.each(['own','refresh','accounts','pick'])('HTTP %s errors remain outside request catch',async stage=>{
  const error=Error('synthetic');({own,refresh,accounts:store.getAccountsForUser,pick})[stage].mockImplementationOnce(()=>{throw error;});await expect(http({url:'raw',l2Path:'/order',playerId:47},'user')).rejects.toBe(error);
});
test('HTTP body serialization input parsing stays inside catch',async()=>{
  const failure=Error('synthetic body coercion');expect(await http({url:'raw',body:{toString(){throw failure;}}},'user')).toMatchObject({ok:true});
  expect(await http({url:'raw',get body(){throw failure;}},'user')).toEqual({ok:false,msg:failure.message});
});
test.each([Error('synthetic execute'), 'raw failure', null, 0].map(value=>[value]))('HTTP request error %s retains message conversion',async error=>{
  execute.mockRejectedValueOnce(error);expect(await http({url:'raw'},'user')).toEqual({ok:false,msg:error instanceof Error?error.message:String(error)});
});
test('HTTP never parses upstream response and preserves result identity even for status 503',async()=>{
  result={status:503,text:'not json'};expect(await http({url:'raw'},'user')).toEqual({ok:true,info:result});expect((await http({url:'raw'},'user')).info).toBe(result);
});
test.each([undefined,null,'',' ','\n'].map(value=>[value]))('book empty token %s is rejected without ports',async tokenId=>{
  expect(await book({tokenId},null)).toEqual({ok:false,msg:'tokenId 必填'});expect(trace).toEqual([]);
});
test('book remains public, trims token id, encodes query and strips gateway slashes',async()=>{
  expect(await book({tokenId:' a/b + ',gateway:'https://clob.polymarket.com/prefix///'},undefined)).toEqual({ok:true,info:{ok:1}});
  expect(trace).toEqual([['execute',{method:'GET',url:'https://clob.polymarket.com/prefix/book?token_id=a%2Fb+%2B'}]]);expect(own).not.toHaveBeenCalled();expect(pick).not.toHaveBeenCalled();
});
test.each([undefined,null,false,0,''].map(value=>[value]))('book falsy gateway %s retains default',async gateway=>{
  await book({tokenId:0,gateway},'ignored');expect(execute.mock.calls[0][0].url).toBe('https://clob.polymarket.com/book?token_id=0');
});
test.each([[' ',null],[' [1] ',[1]],[' raw ','raw']])('book success body %s uses existing parser',async(text,expected)=>{
  result={status:200,text};expect(await book({tokenId:'x'})).toEqual({ok:true,info:expected});
});
test('book parser and upstream errors become original error messages',async()=>{
  result={status:503,text:'x'.repeat(180)};expect(await book({tokenId:'x'})).toEqual({ok:false,msg:'x'.repeat(160)});result={status:200,text:'{bad'};expect((await book({tokenId:'x'})).ok).toBe(false);
});
test('book initial getter errors remain outside request catch',async()=>{
  const failure=Error('synthetic token getter');await expect(book({get tokenId(){throw failure;}})).rejects.toBe(failure);
});
test('HTTP deferred refresh is awaited before reading accounts',async()=>{
  let release;refresh.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=http({url:'raw',l2Path:'/order',playerId:47},'user');for(let i=0;i<10&&!release;i++)await Promise.resolve();expect(store.getAccountsForUser).not.toHaveBeenCalled();release();expect((await pending).ok).toBe(true);
});
test('book waits for request completion',async()=>{
  let release,done=false;execute.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=book({tokenId:'x'}).then(value=>{done=true;return value;});await Promise.resolve();expect(done).toBe(false);release(result);expect((await pending).ok).toBe(true);
});
