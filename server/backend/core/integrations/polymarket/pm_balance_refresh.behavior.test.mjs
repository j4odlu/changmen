import {beforeEach,expect,test,vi} from 'vitest';
vi.mock('@changmen/shared/account_multiply',()=>({normalizeAccountMultiplyField:vi.fn()}));
vi.mock('../../account/account_store.js',()=>({getAccountsFromKv:vi.fn(),updatePlayerBalance:vi.fn()}));
vi.mock('../../account/player_ownership.js',()=>({assertPlayerOwnedByUser:vi.fn()}));
vi.mock('./account_defaults.js',()=>({enrichPmAccountFromPlatformDefaults:vi.fn()}));
vi.mock('../../esport-api/store.js',()=>({default:{getAccountsForUser:vi.fn()}}));
vi.mock('./balance.js',()=>({fetchPolymarketCollateralBalance:vi.fn()}));
vi.mock('./pm_account_context.ts',()=>({resolveOwnedPmAccount:vi.fn(),syncAccountRowInKv:vi.fn()}));
import {normalizeAccountMultiplyField as normalize} from '@changmen/shared/account_multiply';
import {getAccountsFromKv as legacy,updatePlayerBalance as update} from '../../account/account_store.js';
import {assertPlayerOwnedByUser as own} from '../../account/player_ownership.js';
import {enrichPmAccountFromPlatformDefaults as enrich} from './account_defaults.js';
import store from '../../esport-api/store.js';
import {fetchPolymarketCollateralBalance as fetchBalance} from './balance.js';
import {syncAccountRowInKv as sync} from './pm_account_context.ts';
import {handleRefreshPmBalance as refresh} from './pm_balance_refresh.ts';
let trace,row,rows,bal,published;
beforeEach(()=>{
  trace=[];row={accountId:47,provider:'polymarket',token:'synthetic-token',credit:10,balance:5};rows=[row];bal={balance:12.5,currency:'USDT'};published={...row,balance:30,totalProfit:20};
  own.mockReset().mockImplementation(async(...args)=>{trace.push(['own',...args]);return{ok:true};});
  store.getAccountsForUser.mockReset().mockImplementation((...args)=>{trace.push(['accounts',...args]);return rows;});
  legacy.mockReset().mockImplementation(()=>{trace.push(['legacy']);return rows;});
  normalize.mockReset().mockImplementation(raw=>{trace.push(['normalize',raw]);return raw;});
  enrich.mockReset().mockImplementation(raw=>{trace.push(['enrich',raw]);return raw;});
  fetchBalance.mockReset().mockImplementation(async(...args)=>{trace.push(['balance',...args]);return bal;});
  update.mockReset().mockImplementation(async(...args)=>{trace.push(['update',...args]);return null;});
  sync.mockReset().mockImplementation(async(...args)=>{trace.push(['sync',...args]);return published;});
});
test.each([undefined,null,false,0,'',NaN].map(value=>[value]))('missing player id %s stops before ownership',async playerId=>{
  expect(await refresh({playerId},'user')).toEqual({ok:false,msg:'playerId 必填'});expect(trace).toEqual([]);
});
test('ownership refusal preserves identity before account reads',async()=>{
  const failure={ok:false,msg:'synthetic denied',extra:1};own.mockResolvedValueOnce(failure);expect(await refresh({playerId:47},'foreign')).toBe(failure);expect(store.getAccountsForUser).not.toHaveBeenCalled();expect(enrich).not.toHaveBeenCalled();expect(fetchBalance).not.toHaveBeenCalled();
});
test('raw player id passes unchanged and lookup uses exact String comparison',async()=>{
  expect(await refresh({playerId:' 47 '},'user')).toEqual({ok:false,msg:'account 不存在'});expect(own).toHaveBeenCalledWith(' 47 ','user');expect(fetchBalance).not.toHaveBeenCalled();
});
test('first matching row is normalized before provider and credential checks',async()=>{
  rows=[row,{...row,token:'later'}];await refresh({playerId:'47'},'user');expect(normalize).toHaveBeenCalledWith(row);expect(trace.map(item=>item[0])).toEqual(['own','accounts','normalize','enrich','balance','update','sync']);
});
test.each([undefined,null,false,0,''].map(value=>[value]))('falsy user %s retains legacy account source after ownership',async user=>{
  await refresh({playerId:47},user);expect(legacy).toHaveBeenCalledOnce();expect(store.getAccountsForUser).not.toHaveBeenCalled();expect(update).toHaveBeenCalledWith(47,12.5,user);
});
test.each([undefined,null,false].map(value=>[value]))('missing normalized row %s returns current missing-account result',async value=>{
  normalize.mockReturnValueOnce(value);expect(await refresh({playerId:47},'user')).toEqual({ok:false,msg:'account 不存在'});expect(enrich).not.toHaveBeenCalled();
});
test.each(['other','',null,undefined].map(value=>[value]))('provider %s is rejected before credential completion',async provider=>{
  row.provider=provider;expect((await refresh({playerId:47},'user')).msg).toMatch(/仅 Polymarket/);expect(enrich).not.toHaveBeenCalled();
});
test('provider normalization and enriched credentials retain current order',async()=>{
  row.provider=' Polymarket ';row.token='';const enriched={...row,token:'platform-token',gateway:'platform-gateway'};enrich.mockReturnValueOnce(enriched);await refresh({playerId:47},'user');expect(fetchBalance).toHaveBeenCalledWith(enriched);expect(enrich).toHaveBeenCalledWith(row);
});
test.each([undefined,null,false,0,''].map(value=>[value]))('missing enriched token %s stops before balance request',async token=>{
  enrich.mockReturnValueOnce({...row,token});expect(await refresh({playerId:47},'user')).toEqual({ok:false,msg:'PM 账号缺少 token'});expect(fetchBalance).not.toHaveBeenCalled();
});
test.each(['own','accounts','normalize','enrich'])('%s exceptions remain outside balance catch',async stage=>{
  const failure=Error('synthetic');({own,accounts:store.getAccountsForUser,normalize,enrich})[stage].mockImplementationOnce(()=>{throw failure;});await expect(refresh({playerId:47},'user')).rejects.toBe(failure);
});
test.each([undefined,null,false,0,''].map(value=>[value]))('falsy balance response %s returns row with undefined balance without writes',async value=>{
  bal=value;const result=await refresh({playerId:47},'user');expect(result).toEqual({ok:true,info:{...row,balance:undefined}});expect(result.info).not.toBe(row);expect(row.balance).toBe(5);expect(update).not.toHaveBeenCalled();expect(sync).not.toHaveBeenCalled();
});
test.each([['bad',0],[null,0],['',0],[-1,-1],[Infinity,Infinity],['2.5',2.5],[false,0],[true,1]])('raw balance %s keeps Number-or-zero conversion',async(raw,expected)=>{
  bal={balance:raw,currency:'USDT'};await refresh({playerId:47},'user');expect(update).toHaveBeenCalledWith(47,expected,'user');expect(sync.mock.calls[0][1].totalProfit).toBe(expected-10);
});
test('credit conversion and currency fallback remain unchanged',async()=>{
  row.credit='bad';bal={balance:12.5,currency:''};await refresh({playerId:47},'user');expect(sync).toHaveBeenCalledWith(47,{balance:12.5,currency:'USDT',totalProfit:12.5},'user');
});
test('successful response returns synchronized authoritative row identity',async()=>{
  const result=await refresh({playerId:47},'user');expect(result.info).toBe(published);expect(result.info.balance).toBe(30);expect(sync).toHaveBeenCalledWith(47,{balance:12.5,currency:'USDT',totalProfit:2.5},'user');expect(row.balance).toBe(5);
});
test.each([undefined,null,false,0,''].map(value=>[value]))('falsy sync result %s returns current account-missing failure',async value=>{
  sync.mockResolvedValueOnce(value);expect(await refresh({playerId:47},'user')).toEqual({ok:false,msg:'PM 账号不存在'});
});
test.each(['balance','update','sync'])('%s errors inside balance catch retain message response',async stage=>{
  const failure=Error('synthetic '+stage);({balance:fetchBalance,update,sync})[stage].mockRejectedValueOnce(failure);expect(await refresh({playerId:47},'user')).toEqual({ok:false,msg:failure.message});if(stage==='update')expect(sync).not.toHaveBeenCalled();
});
test.each([null,0,'raw failure'].map(value=>[value]))('raw balance error %s retains String conversion',async failure=>{
  fetchBalance.mockRejectedValueOnce(failure);expect(await refresh({playerId:47},'user')).toEqual({ok:false,msg:String(failure)});
});
test('update return value is not newly used as an extra success gate',async()=>{
  update.mockResolvedValueOnce(false);expect((await refresh({playerId:47},'user')).info).toBe(published);expect(sync).toHaveBeenCalledOnce();
});
test('RDS balance update is awaited before metadata synchronization',async()=>{
  let release;update.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=refresh({playerId:47},'user');for(let i=0;i<20&&!release;i++)await Promise.resolve();expect(sync).not.toHaveBeenCalled();release(null);expect((await pending).info).toBe(published);
});
test('metadata synchronization is awaited before successful response',async()=>{
  let release,done=false;sync.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=refresh({playerId:47},'user').then(result=>{done=true;return result;});for(let i=0;i<20&&!release;i++)await Promise.resolve();expect(done).toBe(false);release(published);expect((await pending).info).toBe(published);
});
