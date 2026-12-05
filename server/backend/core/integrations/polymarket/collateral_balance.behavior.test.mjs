import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

vi.mock('./clob_l2.js', () => ({
  parsePolymarketTokenConfig: vi.fn(),
  buildPolymarketL2HeadersFromToken: vi.fn(),
}));
import {parsePolymarketTokenConfig as parse, buildPolymarketL2HeadersFromToken as sign} from './clob_l2.js';
import {fetchPolymarketCollateralBalance as balance} from './balance.js';

let calls, config, signed, time, payload, ok, status, errorText, failAt, thrown;
beforeEach(() => {
  calls = [];config = {};signed = {POLY_SIGNATURE: 'synthetic'};
  time = '1700000000.9';payload = {balance: '2500000'};ok = true;status = 429;errorText = '';failAt = '';thrown = Error('synthetic');
  parse.mockReset().mockImplementation(token => {calls.push(['parse', token]);if (failAt === 'parse') throw thrown;return config;});
  sign.mockReset().mockImplementation((...args) => {calls.push(['sign', ...args]);if (failAt === 'sign') throw thrown;return signed;});
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const kind = String(url).endsWith('/time') ? 'time' : 'balance';
    calls.push([kind + '-fetch', url, init]);if (failAt === kind + '-fetch') throw thrown;
    return {ok: kind === 'time' ? false : ok, status,
      async text() {calls.push([kind + '-text']);if (failAt === kind + '-text') throw thrown;return kind === 'time' ? time : errorText;},
      async json() {calls.push(['json']);if (failAt === 'json') throw thrown;return payload;}};
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('PM collateral balance preserves existing raw inputs and transport', () => {
  test.each([undefined, null, false, 0, '', {}].map(value => [value]))('missing token %s does no work', async account => {
    expect(await balance(account)).toBeNull();expect(calls).toEqual([]);
  });
  test('default gateway, exact signature arguments, headers identity and decimal unit', async () => {
    expect(await balance({token: 'raw token'})).toEqual({balance: 2.5, currency: 'USDT'});
    expect(calls.map(row => row[0])).toEqual(['parse', 'time-fetch', 'time-text', 'sign', 'balance-fetch', 'json']);
    expect(calls[1][1]).toBe('https://clob.polymarket.com/time');
    expect(calls[3]).toEqual(['sign', 'raw token', 'GET', '/balance-allowance', '', 1700000000]);
    expect(calls[4][1]).toBe('https://clob.polymarket.com/balance-allowance?asset_type=COLLATERAL');
    expect(calls[4][2].headers).toBe(signed);
    expect(calls[1][2].signal).toBeInstanceOf(AbortSignal);expect(calls[4][2].signal).toBeInstanceOf(AbortSignal);
  });
  test.each([
    [{signatureType: 0}, '0'],[{signature_type: 3}, '3'],[{signatureType: false}, 'false'],
    [{signatureType: ' a b '}, '+a+b+'],[{signatureType: '', signature_type: 3}, undefined],
    [{signatureType: ' ', signature_type: 3}, undefined],[{signatureType: null, signature_type: 2}, '2'],
    [{signatureType: [], signature_type: 2}, undefined],[{signatureType: ['a', 'b']}, 'a%2Cb'],
  ])('signature type precedence %j', async (input, encoded) => {
    config = input;await balance({token: 'token'});
    expect(calls.find(row => row[0] === 'balance-fetch')[1]).toBe('https://clob.polymarket.com/balance-allowance?asset_type=COLLATERAL' + (encoded === undefined ? '' : '&signature_type=' + encoded));
  });
  test('time endpoint uses origin while balance retains gateway path and removes trailing slashes', async () => {
    await balance({token: 'token', gateway: 'https://custom.invalid:8443/prefix///'});
    expect(calls[1][1]).toBe('https://custom.invalid:8443/time');
    expect(calls[4][1]).toBe('https://custom.invalid:8443/prefix/balance-allowance?asset_type=COLLATERAL');
  });
  test('invalid gateway time failure is swallowed and raw gateway still goes to balance fetch', async () => {
    await balance({token: 'token', gateway: 'raw gateway///'});
    expect(calls.find(row => row[0] === 'sign').at(-1)).toBeUndefined();
    expect(calls.find(row => row[0] === 'balance-fetch')[1]).toBe('raw gateway/balance-allowance?asset_type=COLLATERAL');
  });
  test.each(['', ' ', '0', '-1', 'Infinity', 'NaN', 'garbage'].map(value => [value]))('invalid server time %s uses existing timestamp fallback', async value => {
    time = value;await balance({token: 'token'});expect(calls.find(row => row[0] === 'sign').at(-1)).toBeUndefined();
  });
  test.each(['time-fetch', 'time-text'])('%s failure is swallowed without retry', async stage => {
    failAt = stage;await balance({token: 'token'});expect(calls.find(row => row[0] === 'sign').at(-1)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  test('missing credentials still reads time first and stops before balance request', async () => {
    signed = null;expect(await balance({token: '{}'})).toBeNull();expect(calls.map(row => row[0])).toEqual(['parse', 'time-fetch', 'time-text', 'sign']);
  });
  test.each(['parse', 'sign', 'balance-fetch', 'json'])('%s errors retain identity', async stage => {
    failAt = stage;await expect(balance({token: 'token'})).rejects.toBe(thrown);
  });
  test.each([null, {}, {balance: undefined}, {balance: 'not number'}, {balance: Infinity}, {balance: -Infinity}].map(value => [value]))('nonfinite or missing balance %j remains null', async value => {
    payload = value;expect(await balance({token: 'token'})).toBeNull();
  });
  test.each([[null, 0],['', 0],[false, 0],[true, 0.000001],['-1000000', -1],['0x10', 0.000016],[[], 0],[[2], 0.000002],[1n, 0.000001]])('raw balance %s retains Number conversion', async (raw, expected) => {
    payload = {balance: raw};expect(await balance({token: 'token'})).toEqual({balance: expected, currency: 'USDT'});
  });
  test('non-ok response uses first 160 characters and never parses JSON', async () => {
    ok = false;errorText = 'x'.repeat(180);await expect(balance({token: 'token'})).rejects.toThrow('x'.repeat(160));
    expect(calls.some(row => row[0] === 'json')).toBe(false);
  });
  test('empty error text uses status', async () => {
    ok = false;await expect(balance({token: 'token'})).rejects.toThrow('CLOB 429');
  });
  test('error body failure propagates original error', async () => {
    ok = false;failAt = 'balance-text';await expect(balance({token: 'token'})).rejects.toBe(thrown);
  });
  test('balance getter error remains observable', async () => {
    payload = {get balance() {throw thrown;}};await expect(balance({token: 'token'})).rejects.toBe(thrown);
  });
  test('both timeout values and request order are unchanged', async () => {
    const durations = [];vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {durations.push(ms);return new AbortController().signal;});
    try {await balance({token: 'token'});expect(durations).toEqual([8000, 60000]);} finally {vi.restoreAllMocks();}
  });
});
