import {beforeEach,afterEach,expect,test,vi} from 'vitest';
vi.mock('./pm_account_context.ts',()=>({resolveOwnedPmAccount:vi.fn(),syncAccountRowInKv:vi.fn()}));
vi.mock('./clob_clock.js',()=>({prepareClobClock:vi.fn(),clobClockInfo:vi.fn()}));
vi.mock('./clob_proxy.js',()=>({isAllowedPolymarketUrl:vi.fn(),executePolymarketHttpRequest:vi.fn(),pickPolymarketPolyHeaders:vi.fn(),PM_SUBMIT_ORDER_POST_TIMEOUT_MS:20000}));
import {resolveOwnedPmAccount as resolve} from './pm_account_context.ts';
import {prepareClobClock as prepare,clobClockInfo as info} from './clob_clock.js';
import {isAllowedPolymarketUrl as allowed,executePolymarketHttpRequest as execute} from './clob_proxy.js';
import {handlePmPrepareSubmit as preflight,handlePmSubmitOrder as submit} from './pm_order_submission.ts';
let account,response,trace,mono;
beforeEach(()=>{
  account={token:'synthetic-token',gateway:'https://clob.polymarket.com/prefix///'};response={status:200,text:'{"success":true,"orderID":"synthetic-order"}',timing:{authMs:3,upstreamMs:4}};trace=[];mono=100;
  vi.stubGlobal('performance',{now(){mono+=5;trace.push(['now',mono]);return mono;}});
  resolve.mockReset().mockImplementation(async(...args)=>{trace.push(['resolve',...args]);return{ok:true,account};});
  allowed.mockReset().mockImplementation(url=>{trace.push(['allowed',url]);return true;});
  prepare.mockReset().mockImplementation(async url=>{trace.push(['prepare',url]);return 120000;});
  info.mockReset().mockImplementation(url=>{trace.push(['info',url]);return{source:'clob_time',sampleAgeMs:0};});
  execute.mockReset().mockImplementation(async input=>{trace.push(['execute',input]);return response;});
});
afterEach(()=>vi.unstubAllGlobals());
const handlers=[['prepare',preflight,{}],['submit',submit,{order:{orderType:'FOK'}}]];
test.each(handlers)('%s returns ownership failure identity without preparing or sending',async(name,handler,fields)=>{
  const failure={ok:false,msg:'synthetic denied',extra:1};resolve.mockResolvedValueOnce(failure);expect(await handler({...fields,playerId:47},'user')).toBe(failure);expect(prepare).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
});
test.each(handlers)('%s resolution rejection stays outside handler catch',async(name,handler,fields)=>{
  const error=Error('synthetic resolve');resolve.mockRejectedValueOnce(error);await expect(handler({...fields,playerId:47},'user')).rejects.toBe(error);
});
test('preflight trims gateway slashes and returns the original lease and clock info',async()=>{
  expect(await preflight({playerId:' 47 '},'user')).toEqual({ok:true,info:{ready:true,leaseMs:120000,source:'clob_time',sampleAgeMs:0}});expect(trace).toEqual([['resolve',' 47 ','user'],['allowed','https://clob.polymarket.com/prefix'],['prepare','https://clob.polymarket.com/prefix'],['info','https://clob.polymarket.com/prefix']]);expect(execute).not.toHaveBeenCalled();
});
test('preflight disallowed URL stops before preparing clock',async()=>{
  allowed.mockReturnValueOnce(false);expect(await preflight({playerId:47},'user')).toEqual({ok:false,msg:'URL 不在 Polymarket 允许列表'});expect(prepare).not.toHaveBeenCalled();
});
test.each(['prepare','info','allowed'])('preflight %s Error keeps original message conversion',async stage=>{
  const error=Error('synthetic '+stage);({prepare,info,allowed})[stage].mockImplementationOnce(()=>{throw error;});expect(await preflight({playerId:47},'user')).toEqual({ok:false,msg:error.message});
});
test.each(['raw',0,false].map(value=>[value]))('preflight thrown primitive %s keeps String fallback',async error=>{
  prepare.mockRejectedValueOnce(error);expect(await preflight({playerId:47},'user')).toEqual({ok:false,msg:String(error)});
});
test.each([null,undefined].map(value=>[value]))('preflight thrown %s keeps existing secondary TypeError',async error=>{
  prepare.mockRejectedValueOnce(error);await expect(preflight({playerId:47},'user')).rejects.toBeInstanceOf(TypeError);
});
test('submit timing starts before ownership resolution and outgoing preparation adds auth duration',async()=>{
  const order={order:{a:1},orderType:'FOK'};const result=await submit({playerId:' 47 ',order,clientL2Timestamp:1700000000},'user');expect(trace[0]).toEqual(['now',105]);expect(trace[1]).toEqual(['resolve',' 47 ','user']);
  expect(execute).toHaveBeenCalledExactlyOnceWith({method:'POST',url:'https://clob.polymarket.com/prefix/order',l2Path:'/order',accountToken:'synthetic-token',body:order,timeoutMs:20000,clientL2Timestamp:1700000000});expect(result.info.pmTiming).toEqual({authMs:3,upstreamMs:4,outboundPrepareMs:8});expect(prepare).not.toHaveBeenCalled();
});
test.each(['FOK','GTC'])('%s request parses JSON order without rewriting its fields',async orderType=>{
  const order={order:{a:1},orderType,postOnly:false};await submit({playerId:47,order:' '+JSON.stringify(order)+' '},'user');expect(execute.mock.calls[0][0].body).toEqual(order);
});
test.each([undefined,null,'',' ','raw','true',false,0,1].map(value=>[value]))('invalid order %s retains existing validation',async order=>{
  expect(await submit({playerId:47,order},'user')).toEqual({ok:false,msg:'order 必填'});expect(execute).not.toHaveBeenCalled();
});
test.each([{},[],[1]].map(value=>[value]))('truthy object or array order %j remains accepted without an added schema gate',async order=>{
  expect((await submit({playerId:47,order},'user')).ok).toBe(true);expect(execute.mock.calls[0][0].body).toBe(order);
});
test('order getter errors stay outside submit try/catch',async()=>{
  const error=Error('synthetic order getter');await expect(submit({playerId:47,get order(){throw error;}},'user')).rejects.toBe(error);
});
test('client timestamp getter errors stay inside submit try/catch',async()=>{
  const error=Error('synthetic timestamp getter');expect(await submit({playerId:47,order:{},get clientL2Timestamp(){throw error;}},'user')).toEqual({ok:false,msg:error.message});expect(execute).not.toHaveBeenCalled();
});
test.each([400,401,403,404,422,429])('explicit HTTP %s rejection stays ok:true with rejection marker and original timing identity',async status=>{
  response={status,text:'{"error":" invalid order "}',timing:{authMs:3,upstreamMs:4}};const result=await submit({playerId:47,order:{}},'user');expect(result).toEqual({ok:true,info:{success:false,errorMsg:'invalid order',pmSubmitRejected:true,pmTiming:response.timing}});expect(result.info.pmTiming).toBe(response.timing);expect(execute).toHaveBeenCalledOnce();
});
test('documented disabled and timeout rejections retain existing special classification',async()=>{
  response={status:503,text:JSON.stringify({error:'Trading is currently disabled. Check polymarket.com for updates'}),timing:{authMs:0,upstreamMs:1}};expect((await submit({playerId:47,order:{}},'user')).info.pmSubmitRejected).toBe(true);
  response={status:500,text:'{"error":"order timed out"}'};expect((await submit({playerId:47,order:{}},'user')).info.pmSubmitRejected).toBe(true);
});
test.each(['duplicate order','INVALID_ORDER_DUPLICATED'])('ambiguous rejection %s is not marked as definitely rejected',async error=>{
  response={status:400,text:JSON.stringify({error})};const result=await submit({playerId:47,order:{}},'user');expect(result).toEqual({ok:false,msg:response.text});expect(execute).toHaveBeenCalledOnce();
});
test('unknown 503 error retains failure response and raw snippet',async()=>{
  response={status:503,text:'x'.repeat(180)};expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:false,msg:'x'.repeat(160)});
});
test.each([[{},undefined],[{pmSubmitNotSent:1},undefined],[{pmSubmitNotSent:false},undefined]])('transport error flags %j are not treated as strict true',async(fields)=>{
  const error=Object.assign(Error('synthetic transport'),fields);execute.mockRejectedValueOnce(error);expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:false,msg:error.message});
});
test.each(['synthetic not sent',42,undefined].map(value=>[value]))('strict not-sent marker keeps raw message %s and no retry',async message=>{
  execute.mockRejectedValueOnce({pmSubmitNotSent:true,message});expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:true,info:{success:false,errorMsg:message,pmSubmitNotSent:true}});expect(execute).toHaveBeenCalledOnce();
});
test.each([null,0,'raw failure'].map(value=>[value]))('unflagged thrown %s keeps existing message conversion',async error=>{
  execute.mockRejectedValueOnce(error);expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:false,msg:String(error)});
});
test.each([['',{}],['[]',{}],['[1,2]',{0:1,1:2}],[' raw ',{0:'r',1:'a',2:'w'}]])('success body %s keeps original object-spread semantics',async(text,fields)=>{
  response={status:200,text};expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:true,info:{...fields,pmTiming:{outboundPrepareMs:5}}});
});
test('successful HTTP with success:false is not assigned a new rejection marker',async()=>{
  response={status:200,text:'{"success":false,"error":"not accepted"}'};expect((await submit({playerId:47,order:{}},'user')).info).toEqual({success:false,error:'not accepted',pmTiming:{outboundPrepareMs:5}});
});
test('gateway errors remain inside submit try/catch',async()=>{
  const error=Error('synthetic gateway');account.gateway={toString(){throw error;}};expect(await submit({playerId:47,order:{}},'user')).toEqual({ok:false,msg:error.message});
});
test.each(handlers)('%s waits for its external async stage',async(name,handler,fields)=>{
  let release,done=false;const port=name==='prepare'?prepare:execute;port.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=handler({...fields,playerId:47},'user').then(result=>{done=true;return result;});for(let i=0;i<10&&!release;i++)await Promise.resolve();expect(done).toBe(false);release(name==='prepare'?120000:response);expect((await pending).ok).toBe(true);
});
