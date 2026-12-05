import {beforeEach, expect, test, vi} from 'vitest';
vi.mock('../../esport-api/store.js', () => ({default: {getPlatform: vi.fn()}}));
import store from '../../esport-api/store.js';
import {enrichPmAccountFromPlatformDefaults as enrich} from './account_defaults.js';

beforeEach(() => {
  store.getPlatform.mockReset().mockReturnValue({gateway:'default-gateway', token:'default-token', referer:'default-referer'});
});

test.each([undefined,null,false,0,'',{}, {provider:''}, {provider:0}, {provider:false}].map(value=>[value]))('missing provider %j returns original identity', account => {
  expect(enrich(account)).toBe(account);expect(store.getPlatform).not.toHaveBeenCalled();
});
test.each(['polymarket','Polymarket',' polymarket ',42,true].map(value=>[value]))('provider %s is stringified and uppercased without trimming', provider => {
  const account={provider};expect(enrich(account)).toEqual({...account,gateway:'default-gateway',token:'default-token',referer:'default-referer'});
  expect(store.getPlatform).toHaveBeenCalledExactlyOnceWith(String(provider).toUpperCase());
});
test.each([[1,{}],['account-gateway','account-token'],[[],[]]])('truthy complete credentials bypass defaults regardless of types', (gateway,token) => {
  const account={provider:'polymarket',gateway,token};expect(enrich(account)).toBe(account);expect(store.getPlatform).not.toHaveBeenCalled();
});
test.each([undefined,null,false,0,'',{}, {gateway:'g'}, {token:'t'}, {gateway:0,token:'t'}, {gateway:'g',token:''}].map(value=>[value]))('incomplete platform row %j returns account identity', row => {
  store.getPlatform.mockReturnValue(row);const account={provider:'PM',referer:'existing'};expect(enrich(account)).toBe(account);
});
test.each([undefined,null,false,0,'',NaN].map(value=>[value]))('falsy account field %s is replaced using existing truthiness', value => {
  const account={provider:'PM',gateway:value,token:value,referer:value};const result=enrich(account);
  expect(result).toEqual({provider:'PM',gateway:'default-gateway',token:'default-token',referer:'default-referer'});expect(result).not.toBe(account);
  expect(account.gateway).toBe(value);expect(account.token).toBe(value);expect(account.referer).toBe(value);
});
test('account fields win individually and other own enumerable fields survive shallow copying', () => {
  const nested={},symbol=Symbol('extra'),account={provider:'PM',gateway:'account-gateway',referer:'account-referer',nested,[symbol]:42};
  const result=enrich(account);expect(result.gateway).toBe('account-gateway');expect(result.token).toBe('default-token');expect(result.referer).toBe('account-referer');
  expect(result.nested).toBe(nested);expect(result[symbol]).toBe(42);expect(account.token).toBeUndefined();
});
test('existing token survives while missing gateway is filled', () => {
  expect(enrich({provider:'PM',token:'account-token'})).toEqual({provider:'PM',gateway:'default-gateway',token:'account-token',referer:'default-referer'});
});
test('platform gateway is final referer fallback even if account has its own gateway', () => {
  store.getPlatform.mockReturnValue({gateway:'default-gateway',token:'default-token',referer:''});
  expect(enrich({provider:'PM',gateway:'account-gateway'}).referer).toBe('default-gateway');
});
test('platform raw fields remain uncoerced', () => {
  const gateway={},token=[],referer={};store.getPlatform.mockReturnValue({gateway,token,referer});
  const result=enrich({provider:'PM'});expect(result.gateway).toBe(gateway);expect(result.token).toBe(token);expect(result.referer).toBe(referer);
});
test('frozen source and platform records remain unchanged', () => {
  const account=Object.freeze({provider:'PM'}),row=Object.freeze({gateway:'g',token:'t'});store.getPlatform.mockReturnValue(row);
  expect(enrich(account)).toEqual({provider:'PM',gateway:'g',token:'t',referer:'g'});
});
test('copy retains only own enumerable fields and evaluates getters before overlay fields', () => {
  const order=[],account=Object.create({inherited:'hidden'});account.provider='PM';
  Object.defineProperty(account,'hidden',{value:'hidden'});Object.defineProperty(account,'extra',{enumerable:true,get(){order.push('extra');return 42;}});
  const result=enrich(account);expect(result.extra).toBe(42);expect(Object.hasOwn(result,'hidden')).toBe(false);expect(Object.hasOwn(result,'inherited')).toBe(false);expect(order).toEqual(['extra']);
});
test('store failure is synchronous and retains identity', () => {
  const failure=Error('synthetic store failure');store.getPlatform.mockImplementation(()=>{throw failure;});expect(()=>enrich({provider:'PM'})).toThrow(failure);
});
test('spread getter failure remains synchronous and unchanged', () => {
  const failure=Error('synthetic getter failure'),account={provider:'PM',get extra(){throw failure;}};let caught;try{enrich(account);}catch(error){caught=error;}expect(caught).toBe(failure);
});
test('provider coercion failure happens before store access', () => {
  const failure=Error('synthetic coercion failure');expect(()=>enrich({provider:{toString(){throw failure;}}})).toThrow(failure);expect(store.getPlatform).not.toHaveBeenCalled();
});
