import {expect, test} from 'vitest';
import {parseBodyField,findPolymarketAccountRow,clobGateway,parseUpstreamJson,pmReadFailure,extractHeartbeatId,extractHeartbeatIdFromError} from './pm_client_helpers.ts';

test.each([undefined,null,'',' ', '\n'].map(value=>[value]))('empty body %j remains undefined', value=>expect(parseBodyField(value)).toBeUndefined());
test.each([{},[],[1],new Number(2)].map(value=>[value]))('body objects %j preserve identity', value=>expect(parseBodyField(value)).toBe(value));
test.each([[' {"x":1} ',{x:1}],[' [1,2] ',[1,2]],[' {bad ', '{bad'],[' [bad ', '[bad'],[' true ','true'],[false,'false'],[0,'0'],[' 42 ','42']])('body %s retains object-only JSON parsing', (raw,expected)=>expect(parseBodyField(raw)).toEqual(expected));
test('account lookup trims identifiers, preserves case, normalizes provider and returns first row', ()=>{
  const first={accountId:' AbC ',provider:' Polymarket '},second={accountId:'AbC',provider:'polymarket'};
  expect(findPolymarketAccountRow([first,second],'AbC')).toBe(first);expect(findPolymarketAccountRow([first],'abc')).toBeNull();
});
test('account id nullish fallback preserves empty primary identifier', ()=>{
  const legacy={AccountId:42,provider:'polymarket'},empty={accountId:'',AccountId:42,provider:'polymarket'};
  expect(findPolymarketAccountRow([empty,legacy],'42')).toBe(legacy);expect(findPolymarketAccountRow([legacy],' ')).toBeNull();
});
test('missing row is not silently skipped', ()=>expect(()=>findPolymarketAccountRow([null],'id')).toThrow(TypeError));
test.each([[undefined,'https://clob.polymarket.com'],[null,'https://clob.polymarket.com'],[{gateway:''},'https://clob.polymarket.com'],[{gateway:'https://custom.invalid/prefix///'},'https://custom.invalid/prefix'],[{gateway:' https://custom.invalid/ '},' https://custom.invalid/ '],[{gateway:42},'42']])('gateway %j preserves existing coercion and slash handling', (account,expected)=>expect(clobGateway(account)).toBe(expected));
test.each([['',null],[' ',null],[' {"a":1} ',{a:1}],[' [1] ',[1]],[' true ','true'],['42','42']])('success body %s keeps existing response parsing', (text,expected)=>expect(parseUpstreamJson({status:200,text})).toEqual(expected));
test('invalid object JSON remains a parser error', ()=>expect(()=>parseUpstreamJson({status:200,text:'{bad'})).toThrow(SyntaxError));
test('upstream failure preserves status/raw body and truncates only its message', ()=>{
  const raw='x'.repeat(180);let caught;try{parseUpstreamJson({status:'429',text:raw});}catch(error){caught=error;}
  expect(caught.message).toBe('x'.repeat(160));expect(caught.status).toBe('429');expect(caught.rawText).toBe(raw);
});
test('empty upstream error body uses exact HTTP status fallback', ()=>expect(()=>parseUpstreamJson({status:500,text:''})).toThrow('HTTP 500'));
test.each([[400,400],['429',429],[599,599],[399,undefined],[600,undefined],[400.5,undefined],[Infinity,undefined]])('read error status %s keeps only integer HTTP errors', (status,expected)=>{
  const error=Object.assign(Error('failure'),{status}),result=pmReadFailure(error);expect(result).toEqual({ok:false,msg:'failure',...(expected===undefined?{}:{upstreamStatus:expected})});
});
test('non-Error values retain existing string messages', ()=>{expect(pmReadFailure(null)).toEqual({ok:false,msg:'null'});expect(pmReadFailure('raw')).toEqual({ok:false,msg:'raw'});});
test.each([[undefined,''],[null,''],['raw',''],[{},''],[{heartbeat_id:0},'0'],[{heartbeat_id:false},'false'],[{heartbeat_id:'',heartbeatId:'fallback'},''],[{heartbeat_id:null,heartbeatId:'fallback'},'fallback'],[{heartbeatId:' a '},' a ']])('heartbeat payload %j keeps nullish precedence', (raw,expected)=>expect(extractHeartbeatId(raw)).toBe(expected));
test('heartbeat error raw body wins over message', ()=>{
  const error=Object.assign(Error('{"heartbeat_id":"message"}'),{rawText:'upstream: {"heartbeat_id":"raw"}'});expect(extractHeartbeatIdFromError(error)).toBe('raw');
});
test.each([['prefix {"heartbeatId":"json-id"}','json-id'],['heartbeat_id: abc-123_xyz','abc-123_xyz'],['HEARTBEAT_ID = "quoted-id"','quoted-id'],['no heartbeat',''],['heartbeatId: camel',''],['heartbeat_id: id.with.dot','id']])('heartbeat message %s keeps existing JSON and regex recovery', (raw,expected)=>expect(extractHeartbeatIdFromError(Error(raw))).toBe(expected));
test('getter failures outside recovery try/catch remain observable', ()=>{
  const failure=Error('synthetic getter');expect(()=>extractHeartbeatIdFromError({get rawText(){throw failure;}})).toThrow(failure);
});
test('heartbeat malformed JSON falls back to original message regex', ()=>expect(extractHeartbeatIdFromError(Error('{bad heartbeat_id: recovered'))).toBe('recovered'));
