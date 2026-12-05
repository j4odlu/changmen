import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
const h = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('../../auth/http_identity.js', () => ({ requireHttpUser: h.auth }));
import { handlePolymarketClobL1ApiCreds } from './clob_l1_http.js';
import { POLYMARKET_BUILDER_CODE_DEFAULT, resolvePolymarketBuilderCode } from './builder_code.js';
const contentType = { 'Content-Type': 'application/json; charset=utf-8' };
const primary = '0x' + 'Ab'.repeat(32), fallback = '0x' + 'cd'.repeat(32);
beforeEach(() => { h.auth.mockReset().mockResolvedValue({ user: { id: 'synthetic-owner' } }); vi.stubEnv('POLY_BUILDER_CODE', ''); vi.stubEnv('VITE_POLY_BUILDER_CODE', ''); vi.stubGlobal('fetch', vi.fn(() => { throw Error('Unexpected network call'); })); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
async function call(method = 'POST', reader = () => { throw Error('Body reader must not run'); }) {
  const events = [], req = { method, get body() { throw Error('Request body must not be accessed'); }, on() { throw Error('Request stream must not be read'); } };
  const res = { writeHead: vi.fn((...args) => events.push(['head', ...args])), end: vi.fn((...args) => events.push(['end', ...args])) };
  const handled = await handlePolymarketClobL1ApiCreds(req, res, reader);
  return { req, res, handled, events };
}
describe('retired PM L1 endpoint compatibility', () => {
  it.each(['GET','HEAD','PUT','DELETE','OPTIONS','post','',null,1])('returns 405 before authentication for raw method %j', async method => { const result = await call(method); expect(result.handled).toBe(true); expect(h.auth).not.toHaveBeenCalled(); expect(result.events).toEqual([['head',405,contentType],['end',JSON.stringify({error:'method not allowed'})]]); });
  it.each([null,{},0,Symbol('unused'),() => { throw Error('Must remain unused'); }])('retains an ignored body reader argument: %j', async reader => { const result = await call('POST',reader); expect(h.auth.mock.calls).toHaveLength(1); expect(h.auth.mock.calls[0]).toHaveLength(1); expect(h.auth.mock.calls[0][0]).toBe(result.req); expect(result.handled).toBe(true); expect(result.res.writeHead).toHaveBeenCalledExactlyOnceWith(410,contentType); expect(JSON.parse(result.res.end.mock.calls[0][0])).toEqual({error:'已废弃：请在浏览器内派生 Polymarket apiCreds，勿将 privateKey 提交到服务端'}); });
  it.each([401,403,503])('passes unified authentication failure %s through verbatim', async status => { const body={error:'synthetic',code:'SYNTHETIC',extra:[0,false,null]}; h.auth.mockResolvedValue({error:{status,body}}); const result=await call(); expect(result.events).toEqual([['head',status,contentType],['end',JSON.stringify(body)]]); });
  it('waits for authentication before writing a response', async () => { let finish; h.auth.mockReturnValue(new Promise(done=>{finish=done;})); const res={writeHead:vi.fn(),end:vi.fn()}; const pending=handlePolymarketClobL1ApiCreds({method:'POST'},res); await Promise.resolve(); expect(res.writeHead).not.toHaveBeenCalled(); finish({user:{id:'synthetic'}}); expect(await pending).toBe(true); expect(res.writeHead).toHaveBeenCalledWith(410,contentType); });
  it('propagates authentication rejection without writing a response', async () => { const failure=Error('synthetic auth failure'); h.auth.mockRejectedValue(failure); const res={writeHead:vi.fn(),end:vi.fn()}; await expect(handlePolymarketClobL1ApiCreds({method:'POST'},res)).rejects.toBe(failure); expect(res.writeHead).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled(); });
});
describe('PM Builder Code configuration compatibility', () => {
  it('retains the exact deployed default literal', () => { expect(POLYMARKET_BUILDER_CODE_DEFAULT).toBe('0x58ec38dac8719b354dfd2a47d6ac27ab01babea9102a993c1abe4af30ec2883f'); expect(resolvePolymarketBuilderCode()).toBe(POLYMARKET_BUILDER_CODE_DEFAULT); });
  it('prefers POLY_BUILDER_CODE, trims it and preserves hexadecimal case', () => { vi.stubEnv('POLY_BUILDER_CODE',' \t'+primary+'\n'); vi.stubEnv('VITE_POLY_BUILDER_CODE',fallback); expect(resolvePolymarketBuilderCode()).toBe(primary); });
  it('uses the Vite fallback when the primary value is empty', () => { vi.stubEnv('VITE_POLY_BUILDER_CODE',fallback); expect(resolvePolymarketBuilderCode()).toBe(fallback); });
  it('re-reads the environment on every call', () => { vi.stubEnv('POLY_BUILDER_CODE',primary); expect(resolvePolymarketBuilderCode()).toBe(primary); vi.stubEnv('POLY_BUILDER_CODE',fallback); expect(resolvePolymarketBuilderCode()).toBe(fallback); });
  it.each([' ','0x123','0X'+'a'.repeat(64),'0x'+'a'.repeat(63),'0x'+'a'.repeat(65),'0x'+'g'.repeat(64),'private-synthetic-value'])('rejects invalid primary %j without falling back', value => { vi.stubEnv('POLY_BUILDER_CODE',value); vi.stubEnv('VITE_POLY_BUILDER_CODE',fallback); expect(()=>resolvePolymarketBuilderCode()).toThrow('无效的 POLY_BUILDER_CODE: '+value.trim().slice(0,12)+'…'); });
  it.each([' ', 'invalid', '0x'+'g'.repeat(64)])('rejects invalid fallback %j without selecting the default', value => { vi.stubEnv('VITE_POLY_BUILDER_CODE',value); expect(()=>resolvePolymarketBuilderCode()).toThrow('无效的 POLY_BUILDER_CODE'); });
});
