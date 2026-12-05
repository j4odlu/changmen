import assert from 'node:assert/strict';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {describeBuilderTradesFetchError as describe,fetchBuilderTradesPage as page,fetchAllBuilderTrades as all} from './builder_trade_reader.ts';

let fetch;
beforeEach(()=>{
  vi.stubEnv('POLY_BUILDER_API_KEY','test-key');vi.stubEnv('POLY_BUILDER_SECRET','dGVzdC1zZWNyZXQ=');vi.stubEnv('POLY_BUILDER_PASSPHRASE','test-pass');vi.stubEnv('POLY_BUILDER_CODE','0x'+'a'.repeat(64));vi.stubEnv('POLY_BUILDER_TRADES_TIMEOUT_MS','');
  vi.spyOn(Date,'now').mockReturnValue(1700000000000);vi.spyOn(AbortSignal,'timeout').mockImplementation(()=>new AbortController().signal);
  fetch=vi.fn().mockResolvedValue({ok:true,status:200,text:async()=>'{"data":[],"next_cursor":"LTE="}'});vi.stubGlobal('fetch',fetch);
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
const response=(data,status=200)=>({ok:status>=200&&status<300,status,text:async()=>typeof data==='string'?data:JSON.stringify(data)});
const trade={id:'t',side:'BUY',size:'10000',sizeUsdc:'5000',feeUsdc:'0.2',builderFee:'0.1'};

test.each([
  [{afterSec:42.9},'after','42'],[{afterSec:-1.2},'after','-2'],[{afterSec:'0x10'},'after','16'],[{afterSec:false},'after','0'],[{afterSec:''},'after','0'],
  [{beforeSec:100.9},'before','100'],[{beforeSec:-1.2},'before','-2'],[{market:' a/b + '},'market',' a/b + '],[{nextCursor:'a+b='},'next_cursor','a+b='],
  [{afterSec:Infinity},'after',null],[{afterSec:'bad'},'after',null],[{afterSec:null},'after',null],[{beforeSec:undefined},'before',null],[{market:''},'market',null],[{nextCursor:0},'next_cursor',null],
])('query %j preserves coercion and omission',async(opts,key,expected)=>{await page({builderCode:'0x123',...opts});expect(new URL(fetch.mock.calls[0][0]).searchParams.get(key)).toBe(expected);});
test('exact query order and captured HMAC fixture stay unchanged',async()=>{
  await page({builderCode:'0x123',afterSec:42.9,nextCursor:'a+b='});const[url,init]=fetch.mock.calls[0];expect(new URL(url).pathname+new URL(url).search).toBe('/builder/trades?builder_code=0x123&after=42&next_cursor=a%2Bb%3D');
  expect(init.headers).toEqual({POLY_BUILDER_API_KEY:'test-key',POLY_BUILDER_PASSPHRASE:'test-pass',POLY_BUILDER_SIGNATURE:'Q5C6iVENorGtzyCaJ1n-9W7xWSwusdQ46kdkv65glAg=',POLY_BUILDER_TIMESTAMP:'1700000000',Accept:'application/json'});expect(AbortSignal.timeout).toHaveBeenCalledWith(30000);
});
test.each([['POLY_BUILDER_API_KEY'],['POLY_BUILDER_SECRET'],['POLY_BUILDER_PASSPHRASE']])('missing %s refuses before fetch',async key=>{vi.stubEnv(key,'');vi.stubEnv('POLY_BUILDER_KEY','');await expect(page({builderCode:'0x123'})).rejects.toThrow(/未配置 POLY_BUILDER/);expect(fetch).not.toHaveBeenCalled();});
test('existing key alias is accepted',async()=>{vi.stubEnv('POLY_BUILDER_API_KEY','');vi.stubEnv('POLY_BUILDER_KEY',' alias-key ');await page();expect(fetch.mock.calls[0][1].headers.POLY_BUILDER_API_KEY).toBe('alias-key');});
test('invalid fallback code fails before fetch',async()=>{vi.stubEnv('POLY_BUILDER_CODE','invalid');await expect(page()).rejects.toThrow(/无效的 POLY_BUILDER_CODE/);expect(fetch).not.toHaveBeenCalled();});
test.each(['0','17','bad'])('timeout env %s retains raw Number conversion',async value=>{vi.stubEnv('POLY_BUILDER_TRADES_TIMEOUT_MS',value);await page();expect(AbortSignal.timeout).toHaveBeenCalledWith(Number(value));});
test.each([[401,'{"error":"synthetic unauthorized"}','synthetic unauthorized'],[429,'raw failure','raw failure'],[503,'x'.repeat(450),'x'.repeat(400)],[400,'{"error":""}','{"error":""}'],[400,'{"error":47}','47']])('HTTP %s error retains existing detail selection',async(status,body,detail)=>{fetch.mockResolvedValue(response(body,status));await expect(page()).rejects.toThrow('Polymarket builder/trades '+status+': '+detail);expect(fetch).toHaveBeenCalledTimes(1);});
test('successful JSON payload is returned without schema filtering',async()=>{fetch.mockResolvedValue(response({unrecognized:true,next_cursor:47}));expect(await page()).toEqual({unrecognized:true,next_cursor:47});});
test('invalid JSON keeps existing request error wrapper',async()=>{fetch.mockResolvedValue(response('{broken'));await expect(page()).rejects.toThrow(/Polymarket builder\/trades 请求失败/);expect(fetch).toHaveBeenCalledTimes(1);});
test('response text rejection is wrapped without retry',async()=>{fetch.mockResolvedValue({ok:true,text:async()=>{throw Error('synthetic body error');}});await expect(page()).rejects.toThrow(/synthetic body error/);expect(fetch).toHaveBeenCalledTimes(1);});
test('fetch rejection unwraps original cause and keeps network hint',async()=>{const error=Object.assign(TypeError('fetch failed'),{cause:Object.assign(Error('Connect Timeout'),{code:'UND_ERR_CONNECT_TIMEOUT'})});fetch.mockRejectedValue(error);await expect(page()).rejects.toThrow(/UND_ERR_CONNECT_TIMEOUT: Connect Timeout/);await expect(page()).rejects.toThrow(/VITE_API_PROXY/);expect(fetch).toHaveBeenCalledTimes(2);});
test('already formatted HTTP error retains identity',async()=>{const error=Error('Polymarket builder/trades 500: synthetic');fetch.mockRejectedValue(error);await assert.rejects(page(),caught=>caught===error);});
test.each([['Polymarket builder/trades 429: raw'],['未配置 POLY_BUILDER synthetic']])('preformatted error %s passes through',value=>expect(describe(Error(value))).toBe(value));
test.each([[null,'unknown'],[undefined,'unknown'],[0,'0'],['raw','raw'],[{cause:0},'[object Object]']])('error input %s keeps string fallback', (input,raw)=>expect(describe(input,'synthetic-host')).toContain('：'+raw));
test('cause details are not duplicated',()=>{const error=Object.assign(Error('contains detail'),{cause:Error('detail')});expect(describe(error)).not.toContain('(detail)');});
test('raw cause retains string conversion',()=>expect(describe({cause:47},'host')).toContain('[object Object] (47)'));
test('nonnetwork errors do not add connectivity hint',()=>expect(describe(Error('ordinary failure'))).not.toContain('VITE_API_PROXY'));

test('two pages preserve filters, normalized units and summary',async()=>{
  fetch.mockResolvedValueOnce(response({data:[trade],next_cursor:'a+b='})).mockResolvedValueOnce(response({data:[{...trade,id:'sell',side:'SELL',sizeUsdc:'2.5'}],next_cursor:'LTE='}));const result=await all({afterSec:42.9,beforeSec:100.9});
  expect(result.pagesFetched).toBe(2);expect(result.trades[0].sizeShares).toBe(10000);expect(result.summary.volumeUsdc).toBe(5002.5);expect(result.summary.buyCount).toBe(1);expect(result.summary.sellCount).toBe(1);expect(result.hasMore).toBe(false);const params=new URL(fetch.mock.calls[1][0]).searchParams;expect(params.get('after')).toBe('42');expect(params.get('before')).toBe('100');expect(params.get('next_cursor')).toBe('a+b=');
});
test.each([undefined,null,'','LTE='])('terminal cursor %s stops existing page loop',async cursor=>{fetch.mockResolvedValue(response({data:[trade],next_cursor:cursor}));const result=await all();expect(result.pagesFetched).toBe(1);expect(result.hasMore).toBe(false);expect(result.nextCursor).toBe(cursor??null);});
test('empty page stops but nonterminal cursor still marks hasMore',async()=>{fetch.mockResolvedValue(response({data:[],next_cursor:'more'}));const result=await all();expect(result.pagesFetched).toBe(1);expect(result.hasMore).toBe(true);expect(fetch).toHaveBeenCalledTimes(1);});
test.each([null,{},'raw',47])('nonarray data %s remains an empty batch',async data=>{fetch.mockResolvedValue(response({data,next_cursor:'more'}));expect((await all()).trades).toEqual([]);expect(fetch).toHaveBeenCalledTimes(1);});
test.each([[undefined,5],[0,5],[-1,1],[1.5,2],[99,20]])('page cap %s preserves Number default, clamp and fraction',async(maxPages,expected)=>{fetch.mockResolvedValue(response({data:[trade],next_cursor:'repeat'}));const result=await all({maxPages});expect(result.pagesFetched).toBe(expected);expect(fetch).toHaveBeenCalledTimes(expected);expect(result.hasMore).toBe(true);});
test('trade cap retains prefix and marks terminal cursor as hasMore on truncation',async()=>{fetch.mockResolvedValue(response({data:[trade,{...trade,id:'dropped'}],next_cursor:'LTE='}));const result=await all({maxTrades:1});expect(result.trades.map(row=>row.id)).toEqual(['t']);expect(result.summary.volumeUsdc).toBe(5000);expect(result.hasMore).toBe(true);});
test('fractional trade cap still slices using existing integer coercion',async()=>{fetch.mockResolvedValue(response({data:[trade,trade],next_cursor:'LTE='}));const result=await all({maxTrades:1.5});expect(result.trades.length).toBe(1);expect(result.hasMore).toBe(true);});
test('all rows are normalized before cap truncation',async()=>{fetch.mockResolvedValue(response({data:[trade,{matchTime:1e20}],next_cursor:'LTE='}));await expect(all({maxTrades:1})).rejects.toThrow(RangeError);expect(fetch).toHaveBeenCalledTimes(1);});
test('later-page failure rejects without publishing a partial result',async()=>{fetch.mockResolvedValueOnce(response({data:[trade],next_cursor:'more'})).mockResolvedValueOnce(response({error:'rate limit'},429));await expect(all()).rejects.toThrow('Polymarket builder/trades 429: rate limit');expect(fetch).toHaveBeenCalledTimes(2);});
test('repeated cursor is governed by page cap without new deduplication',async()=>{fetch.mockResolvedValue(response({data:[trade],next_cursor:'repeat'}));const result=await all({maxPages:3});expect(result.trades.length).toBe(3);expect(result.summary.volumeUsdc).toBe(15000);});
test('response body completion is awaited before summary resolves',async()=>{let release,started=false,done=false;const gate=new Promise(resolve=>{release=resolve;});fetch.mockResolvedValue({ok:true,text:async()=>{started=true;await gate;return JSON.stringify({data:[trade],next_cursor:'LTE='});}});const pending=all().then(value=>{done=true;return value;});for(let i=0;i<100&&!started;i++)await new Promise(resolve=>setImmediate(resolve));expect(started).toBe(true);expect(done).toBe(false);release();expect((await pending).summary.volumeUsdc).toBe(5000);});
