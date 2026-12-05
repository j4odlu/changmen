import {beforeEach,afterEach,expect,test,vi} from 'vitest';
vi.mock('../../account/account_store.js',()=>({getAccountsFromKv:vi.fn()}));
vi.mock('../../account/player_ownership.js',()=>({assertPlayerOwnedByUser:vi.fn()}));
vi.mock('../../db/store.js',()=>({refreshAccountsFromRdsIfEmpty:vi.fn()}));
vi.mock('../../esport-api/store.js',()=>({default:{getAccountsForUser:vi.fn(),updateAccountForUser:vi.fn()}}));
import * as accountStore from '../../account/account_store.js';
import {assertPlayerOwnedByUser as own} from '../../account/player_ownership.js';
import {refreshAccountsFromRdsIfEmpty as refresh} from '../../db/store.js';
import store from '../../esport-api/store.js';
import {resolveOwnedPmAccount as resolve,syncAccountRowInKv as sync} from './pm_account_context.ts';
let trace,row,rows,legacy,published;
beforeEach(()=>{
  trace=[];row={accountId:47,provider:'polymarket',token:'synthetic',balance:10};rows=[row];legacy=[];published={...row,balance:30};
  own.mockReset().mockImplementation(async(...args)=>{trace.push(['own',...args]);return{ok:true};});
  refresh.mockReset().mockImplementation(async(...args)=>{trace.push(['refresh',...args]);});
  store.getAccountsForUser.mockReset().mockImplementation((...args)=>{trace.push(['accounts',...args]);return rows;});
  store.updateAccountForUser.mockReset().mockImplementation(async(...args)=>{trace.push(['update',...args]);return published;});
  accountStore.getAccountsFromKv.mockReset().mockImplementation(()=>{trace.push(['legacy']);return legacy;});
});
afterEach(()=>vi.restoreAllMocks());
test.each([undefined,null,false,0,'',NaN].map(value=>[value]))('missing user %s stops before any account access',async user=>{
  expect(await resolve(47,user)).toEqual({ok:false,msg:'请先登录'});expect(trace).toEqual([]);
});
test.each([undefined,null,'',' ','\n'].map(value=>[value]))('missing player %s stops before ownership access',async id=>{
  expect(await resolve(id,'user')).toEqual({ok:false,msg:'playerId 必填'});expect(trace).toEqual([]);
});
test('ownership refusal preserves object identity and prevents refresh or reads',async()=>{
  const failure={ok:false,msg:'synthetic denied',extra:42};own.mockResolvedValueOnce(failure);
  expect(await resolve(47,'user')).toBe(failure);expect(refresh).not.toHaveBeenCalled();expect(store.getAccountsForUser).not.toHaveBeenCalled();
});
test('raw identifiers reach ports unchanged before lookup normalization',async()=>{
  expect((await resolve(' 47 ','user')).account).toBe(row);expect(trace).toEqual([['own',' 47 ','user'],['refresh','user'],['accounts','user']]);
});
test('account lookup retains provider normalization and first-match identity',async()=>{
  rows=[{accountId:' 47 ',provider:' Polymarket ',token:{}},{accountId:47,provider:'polymarket',token:'later'}];expect((await resolve(47,'user')).account).toBe(rows[0]);
});
test.each([undefined,null,false,0,''].map(value=>[value]))('falsy account token %s keeps existing failure',async token=>{
  rows=[{...row,token}];expect(await resolve(47,'user')).toEqual({ok:false,msg:'PM 账号不存在或缺少 token'});
});
test('foreign provider and absent account do not fall back to platform credentials',async()=>{
  rows=[{...row,provider:'other'}];expect((await resolve(47,'user')).ok).toBe(false);rows=[];expect((await resolve(47,'user')).ok).toBe(false);
});
test.each(['own','refresh','accounts'])('%s failure propagates original error without wrapping',async stage=>{
  const error=Error('synthetic');({own,refresh,accounts:store.getAccountsForUser})[stage].mockImplementationOnce(()=>{throw error;});await expect(resolve(47,'user')).rejects.toBe(error);
});
test('deferred ownership is awaited before refresh starts',async()=>{
  let release;own.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const result=resolve(47,'user');await Promise.resolve();expect(refresh).not.toHaveBeenCalled();release({ok:true});expect((await result).ok).toBe(true);
});
test('deferred refresh is awaited before reading account cache',async()=>{
  let release;refresh.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const result=resolve(47,'user');for(let i=0;i<10&&!release;i++)await Promise.resolve();expect(store.getAccountsForUser).not.toHaveBeenCalled();release();expect((await result).account).toBe(row);
});
test('owner sync passes raw arguments and preserveBalance option, returning committed result identity',async()=>{
  const updates={balance:12.5,currency:'USDT'};expect(await sync(' 47 ',updates,'user')).toBe(published);expect(trace).toEqual([['update','user',' 47 ',updates,{preserveBalance:true}]]);
});
test.each([null,undefined,false,0,''].map(value=>[value]))('owner sync returns original store value %s',async value=>{
  store.updateAccountForUser.mockResolvedValueOnce(value);expect(await sync(47,{},'user')).toBe(value);
});
test('owner sync awaits publication and preserves rejection identity',async()=>{
  let release,done=false;store.updateAccountForUser.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const result=sync(47,{},'user').then(value=>{done=true;return value;});await Promise.resolve();expect(done).toBe(false);release(published);expect(await result).toBe(published);
  const failure=Error('synthetic commit failure');store.updateAccountForUser.mockRejectedValueOnce(failure);await expect(sync(47,{},'user')).rejects.toBe(failure);
});
test('legacy fallback clones rows, retains nested identity and overwrites updateTime after patch',async()=>{
  vi.spyOn(Date,'now').mockReturnValue(1700000000123);const nested={};legacy=[{accountId:47,balance:10,nested}];const updates={balance:12.5,updateTime:0};const result=await sync('47',updates,undefined);
  expect(result).toEqual({accountId:47,balance:12.5,nested,updateTime:1700000000123});expect(result).not.toBe(legacy[0]);expect(result.nested).toBe(nested);expect(legacy[0].balance).toBe(10);expect(store.updateAccountForUser).not.toHaveBeenCalled();
});
test('legacy first exact string id wins without trimming or AccountId fallback',async()=>{
  legacy=[{accountId:' 47 ',balance:1},{AccountId:47,balance:2},{accountId:47,balance:3},{accountId:'47',balance:4}];expect((await sync(47,{balance:9},null)).balance).toBe(9);expect(legacy.map(row=>row.balance)).toEqual([1,2,3,4]);
});
test('legacy missing account returns null without reading updates or clock',async()=>{
  const time=vi.spyOn(Date,'now');expect(await sync(47,{get x(){throw Error('must not read');}},null)).toBeNull();expect(time).not.toHaveBeenCalled();
});
test('legacy raw string patch keeps object spread semantics',async()=>{
  legacy=[{accountId:47}];expect(await sync(47,'ab',false)).toMatchObject({0:'a',1:'b',accountId:47});
});
test('legacy source read failure remains observable',async()=>{
  const failure=Error('synthetic legacy failure');accountStore.getAccountsFromKv.mockImplementationOnce(()=>{throw failure;});await expect(sync(47,{},false)).rejects.toBe(failure);
});
