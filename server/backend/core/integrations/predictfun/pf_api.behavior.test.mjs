import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const ports = vi.hoisted(() => ({base: vi.fn(), key: vi.fn()}));
vi.mock('./house_credentials.js', () => ({resolvePredictFunApiBase: ports.base, resolvePredictFunApiKey: ports.key}));
import * as api from './pf_api.js';

let fetchPort;
beforeEach(() => {
  ports.base.mockReset().mockReturnValue('https://synthetic.invalid');
  ports.key.mockReset().mockReturnValue('synthetic-key');
  fetchPort = vi.fn().mockResolvedValue(new Response('{"data":{"id":7}}'));
  vi.stubGlobal('fetch', fetchPort);
});
afterEach(() => vi.unstubAllGlobals());

describe('PF HTTP boundary characterization', () => {
  it.each([undefined, null, false, 0, '', 'key'])('preserves API key truthiness: %s', key => {
    ports.key.mockReturnValue(key);
    expect(api.predictFunApiHeaders({'x-api-key':'caller', Accept:'custom'})).toEqual({Accept:'custom','x-api-key':key || 'caller'});
  });
  it.each([undefined, null, false, 0, '', 'xy', {extra:1}])('preserves raw header spread: %s', extra => {
    expect(api.predictFunApiHeaders(extra)).toEqual({Accept:'application/json', ...extra, 'x-api-key':'synthetic-key'});
  });
  it('reads spread getters before credentials and preserves their failures', () => {
    const failure = Error('getter');
    expect(() => api.predictFunApiHeaders({get Accept(){throw failure;}})).toThrow(failure);
    expect(ports.key).not.toHaveBeenCalled();
  });
  it.each([undefined, null, false, 0, '', 'token', 1, true])('preserves GET JWT truthiness: %s', async jwt => {
    await api.predictFunGetAuth('/orders', jwt);
    const [url, init] = fetchPort.mock.calls[0];
    expect(url).toBe('https://synthetic.invalid/orders');
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({Accept:'application/json','x-api-key':'synthetic-key', ...(jwt ? {Authorization:`Bearer ${jwt}`} : {})});
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it.each([undefined, null, false, 0, '', 'x', [1], {a:2}])('preserves POST body serialization: %s', async body => {
    await api.predictFunPost('/orders', body, 'jwt');
    const init = fetchPort.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify(body ?? {}));
    expect(init.headers).toEqual({Accept:'application/json','x-api-key':'synthetic-key','Content-Type':'application/json',Authorization:'Bearer jwt'});
  });
  it.each([1n, (() => {const v={};v.self=v;return v;})()])('serialization failures precede fetch: %s', async body => {
    await expect(api.predictFunPost('/orders', body)).rejects.toThrow(TypeError);
    expect(fetchPort).not.toHaveBeenCalled();
  });
  it.each(['', '  \n', 'null', 'false', '0', '"text"', '[1]', '{"a":2}', ' bad json '])('preserves successful response parsing: %s', async text => {
    fetchPort.mockResolvedValue(new Response(text));
    let result=null;if(text.trim()){try{result=JSON.parse(text);}catch{result=text;}}
    expect(await api.predictFunGet('/raw')).toEqual(result);
  });
  it.each(['', ' ', 'null', 'false', '0', '{"error":"bad"}', 'x'.repeat(350)])('preserves HTTP error body and snippet: %s', async text => {
    fetchPort.mockResolvedValue(new Response(text,{status:403}));
    let body=null;if(text.trim()){try{body=JSON.parse(text);}catch{body=text;}}
    const message=(typeof body==='string'?body.slice(0,300):JSON.stringify(body??{}).slice(0,300))||'HTTP 403';
    await expect(api.predictFunGet('/raw')).rejects.toMatchObject({message,status:403,body});
  });
  it.each(['TimeoutError','AbortError','OtherError'])('preserves transport failure classification: %s', async name => {
    const failure=Object.assign(Error('transport'),{name});fetchPort.mockRejectedValue(failure);
    try{await api.predictFunGet('/slow');throw Error('expected rejection');}catch(error){
      if(name==='OtherError')expect(error).toBe(failure);
      else expect(error.message).toMatch(/^Predict.fun 上游超时（\/slow，\d+ms）$/);
    }
  });
  it('does not rewrite AbortError while reading a response body', async () => {
    const failure=Object.assign(Error('body'),{name:'AbortError'});
    fetchPort.mockResolvedValue({ok:true,text:()=>Promise.reject(failure)});
    await expect(api.predictFunGet('/body')).rejects.toBe(failure);
  });
  it('preserves credential failure identity before fetch', async () => {
    const failure=Error('config');ports.base.mockImplementation(()=>{throw failure;});
    await expect(api.predictFunGet('/raw')).rejects.toBe(failure);
    expect(fetchPort).not.toHaveBeenCalled();
  });
  for(const method of ['fetchPredictMarket','fetchPredictOrderbook']){
    it.each([undefined,null,'','  '])(`${method} skips blank identifiers: %s`, async id => {
      expect(await api[method](id)).toBeNull();expect(fetchPort).not.toHaveBeenCalled();
    });
    it.each([undefined,null,false,0,'',[],{id:4}])(`${method} preserves data nullish unwrapping: %s`, async data => {
      fetchPort.mockResolvedValue(new Response(JSON.stringify({data})));
      expect(await api[method](' a/b ? ')).toEqual(data??null);
      expect(fetchPort.mock.calls[0][0]).toBe('https://synthetic.invalid/v1/markets/a%2Fb%20%3F'+(method==='fetchPredictOrderbook'?'/orderbook':''));
    });
  }
  it('preserves the AbortController fallback and schedules the original timeout', async () => {
    const signal={},abort=vi.fn(),schedule=vi.fn();
    vi.stubGlobal('AbortSignal',undefined);vi.stubGlobal('AbortController',class{signal=signal;abort=abort;});vi.stubGlobal('setTimeout',schedule);
    await api.predictFunGet('/fallback');expect(fetchPort.mock.calls[0][1].signal).toBe(signal);
    expect(schedule.mock.calls[0][1]).toBeGreaterThanOrEqual(1000);schedule.mock.calls[0][0]();expect(abort).toHaveBeenCalledOnce();
  });
});
