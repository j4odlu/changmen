import {beforeEach,expect,test,vi} from 'vitest';
vi.mock('./pm_account_context.ts',()=>({resolveOwnedPmAccount:vi.fn(),syncAccountRowInKv:vi.fn()}));
vi.mock('./clob_proxy.js',()=>({isAllowedPolymarketUrl:vi.fn(),executePolymarketHttpRequest:vi.fn(),pickPolymarketPolyHeaders:vi.fn(),PM_SUBMIT_ORDER_POST_TIMEOUT_MS:20000}));
import {resolveOwnedPmAccount as resolve} from './pm_account_context.ts';
import {executePolymarketHttpRequest as execute} from './clob_proxy.js';
import {handlePmHeartbeat as heartbeat,handlePmCancelOrder as cancel} from './pm_order_control.ts';
let account,response,trace;
beforeEach(()=>{
  account={token:'synthetic-token',gateway:'https://clob.polymarket.com/prefix///'};response={status:200,text:'{"heartbeat_id":"next-id"}'};trace=[];
  resolve.mockReset().mockImplementation(async(...args)=>{trace.push(['resolve',...args]);return{ok:true,account};});
  execute.mockReset().mockImplementation(async input=>{trace.push(['execute',input]);return response;});
});
const handlers=[['heartbeat',heartbeat,{}],['cancel',cancel,{orderId:'x'}]];
test.each(handlers)('%s returns ownership refusal identity before later body getters',async(name,handler,fields)=>{
  const failure={ok:false,msg:'synthetic denied',extra:42};resolve.mockResolvedValueOnce(failure);expect(await handler({...fields,playerId:47,get heartbeatId(){throw Error('must not read');},get orderId(){throw Error('must not read');}},'user')).toBe(failure);expect(execute).not.toHaveBeenCalled();
});
test.each(handlers)('%s resolution failures remain rejections',async(name,handler,fields)=>{
  const failure=Error('synthetic resolve');resolve.mockRejectedValueOnce(failure);await expect(handler({...fields,playerId:47},'user')).rejects.toBe(failure);
});
test.each(handlers)('%s waits for ownership resolution',async(name,handler,fields)=>{
  let release;resolve.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=handler({...fields,playerId:47},'user');await Promise.resolve();expect(execute).not.toHaveBeenCalled();release({ok:true,account});expect((await pending).ok).toBe(true);
});
test.each([[{},''],[{heartbeatId:' old '},'old'],[{heartbeat_id:' legacy '},'legacy'],[{heartbeatId:'',heartbeat_id:'ignored'},''],[{heartbeatId:null,heartbeat_id:'fallback'},'fallback'],[{heartbeatId:0},'0'],[{heartbeatId:false},'false']])('heartbeat input %j preserves aliases and string conversion',async(fields,id)=>{
  await heartbeat({playerId:' 47 ',...fields},'user');expect(resolve).toHaveBeenCalledWith(' 47 ','user');expect(execute).toHaveBeenCalledExactlyOnceWith({method:'POST',url:'https://clob.polymarket.com/prefix/v1/heartbeats',l2Path:'/v1/heartbeats',accountToken:'synthetic-token',body:{heartbeat_id:id}});
});
test.each([[{},'old'],[{heartbeat_id:''},'old'],[{heartbeat_id:0},'0'],[{heartbeat_id:false},'false'],[{heartbeat_id:null,heartbeatId:'camel'},'camel'],[{heartbeat_id:' raw '},' raw ']])('heartbeat success payload %j preserves existing fallback',async(payload,expected)=>{
  response={status:200,text:JSON.stringify(payload)};expect(await heartbeat({playerId:47,heartbeatId:' old '},'user')).toEqual({ok:true,info:{heartbeat_id:expected}});expect(execute).toHaveBeenCalledOnce();
});
test('raw upstream error body can recover id beyond the 160-character error snippet',async()=>{
  const text=JSON.stringify({padding:'x'.repeat(180),heartbeat_id:'recovered'});execute.mockResolvedValueOnce({status:400,text}).mockResolvedValueOnce({status:200,text:'{}'});
  expect(await heartbeat({playerId:47,heartbeatId:'old'},'user')).toEqual({ok:true,info:{heartbeat_id:'recovered'}});expect(execute).toHaveBeenCalledTimes(2);expect(execute.mock.calls.map(([input])=>input.body)).toEqual([{heartbeat_id:'old'},{heartbeat_id:'recovered'}]);expect(resolve).toHaveBeenCalledOnce();
});
test('rawText id wins over a different id in Error message',async()=>{
  execute.mockRejectedValueOnce(Object.assign(Error('heartbeat_id: message-id'),{rawText:'{"heartbeat_id":"raw-id"}'})).mockResolvedValueOnce({status:200,text:'{"heartbeat_id":"next"}'});
  expect(await heartbeat({playerId:47},'user')).toEqual({ok:true,info:{heartbeat_id:'next'}});expect(execute.mock.calls[1][0].body).toEqual({heartbeat_id:'raw-id'});
});
test.each(['heartbeat_id: regex-id','HEARTBEAT_ID = "regex-id"','prefix {"heartbeatId":"regex-id"}'])('heartbeat error %s uses existing recovery parser',async message=>{
  execute.mockRejectedValueOnce(Error(message)).mockResolvedValueOnce({status:200,text:'{}'});expect(await heartbeat({playerId:47},'user')).toEqual({ok:true,info:{heartbeat_id:'regex-id'}});expect(execute).toHaveBeenCalledTimes(2);
});
test.each([Error('unrecoverable'),'raw failure',null,0].map(value=>[value]))('unrecoverable heartbeat error %s does not retry',async error=>{
  execute.mockRejectedValueOnce(error);expect(await heartbeat({playerId:47},'user')).toEqual({ok:false,msg:error instanceof Error?error.message:String(error)});expect(execute).toHaveBeenCalledOnce();
});
test('heartbeat retry failure with another recoverable id never triggers a third attempt',async()=>{
  execute.mockRejectedValueOnce(Error('heartbeat_id: first')).mockRejectedValueOnce(Error('heartbeat_id: second'));
  expect(await heartbeat({playerId:47},'user')).toEqual({ok:false,msg:'heartbeat_id: second'});expect(execute).toHaveBeenCalledTimes(2);
});
test.each([null,0,'raw retry'].map(value=>[value]))('heartbeat retry thrown value %s keeps String message conversion',async error=>{
  execute.mockRejectedValueOnce(Error('heartbeat_id: first')).mockRejectedValueOnce(error);expect(await heartbeat({playerId:47},'user')).toEqual({ok:false,msg:String(error)});expect(execute).toHaveBeenCalledTimes(2);
});
test('heartbeat gateway and initial id preparation errors remain outside request catch',async()=>{
  const failure=Error('synthetic gateway');account.gateway={toString(){throw failure;}};await expect(heartbeat({playerId:47},'user')).rejects.toBe(failure);account.gateway='raw';await expect(heartbeat({playerId:47,get heartbeatId(){throw failure;}},'user')).rejects.toBe(failure);
});
test('error recovery getter failure remains a rejection without an added catch',async()=>{
  const failure=Error('synthetic rawText getter');execute.mockRejectedValueOnce({get rawText(){throw failure;}});await expect(heartbeat({playerId:47},'user')).rejects.toBe(failure);expect(execute).toHaveBeenCalledOnce();
});
test.each([undefined,null,'',' ','\n'].map(value=>[value]))('cancel empty order id %s returns validation failure after resolution',async orderId=>{
  expect(await cancel({playerId:47,orderId},'user')).toEqual({ok:false,msg:'orderId 必填'});expect(execute).not.toHaveBeenCalled();
});
test.each([[{orderId:' a/b" '},'a/b"'],[{orderID:' legacy '},'legacy'],[{orderId:null,orderID:0},'0'],[{orderId:false},'false']])('cancel fields %j preserve exact payload id',async(fields,id)=>{
  response={status:200,text:'{"canceled":["x"],"not_canceled":{}}'};expect((await cancel({playerId:47,...fields},'user')).info).toEqual({canceled:['x'],not_canceled:{}});expect(execute).toHaveBeenCalledExactlyOnceWith({method:'DELETE',url:'https://clob.polymarket.com/prefix/order',l2Path:'/order',accountToken:'synthetic-token',body:{orderID:id}});
});
test('empty primary order id suppresses legacy alias',async()=>{
  expect(await cancel({playerId:47,orderId:'',orderID:'ignored'},'user')).toEqual({ok:false,msg:'orderId 必填'});expect(execute).not.toHaveBeenCalled();
});
test('cancel gateway coercion is inside its request catch',async()=>{
  const failure=Error('synthetic gateway');account.gateway={toString(){throw failure;}};expect(await cancel({playerId:47,orderId:'x'},'user')).toEqual({ok:false,msg:failure.message});expect(execute).not.toHaveBeenCalled();
});
test('cancel order id getter is outside its request catch',async()=>{
  const failure=Error('synthetic id');await expect(cancel({playerId:47,get orderId(){throw failure;}},'user')).rejects.toBe(failure);
});
test.each([['',null],['[]',[]],[' raw ','raw'],['{"success":false}',{success:false}]])('cancel success response %s retains original parsing',async(text,expected)=>{
  response={status:200,text};expect(await cancel({playerId:47,orderId:'x'},'user')).toEqual({ok:true,info:expected});
});
test('cancel upstream error truncates message without adding upstreamStatus or retry',async()=>{
  response={status:503,text:'x'.repeat(180)};expect(await cancel({playerId:47,orderId:'x'},'user')).toEqual({ok:false,msg:'x'.repeat(160)});expect(execute).toHaveBeenCalledOnce();
});
test.each([Error('synthetic cancel'),'raw failure',null,0].map(value=>[value]))('cancel error %s keeps message conversion without retry',async error=>{
  execute.mockRejectedValueOnce(error);expect(await cancel({playerId:47,orderId:'x'},'user')).toEqual({ok:false,msg:error instanceof Error?error.message:String(error)});expect(execute).toHaveBeenCalledOnce();
});
test.each(handlers)('%s awaits transport completion',async(name,handler,fields)=>{
  let release,done=false;execute.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));const pending=handler({...fields,playerId:47},'user').then(result=>{done=true;return result;});for(let i=0;i<10&&!release;i++)await Promise.resolve();expect(done).toBe(false);release(response);expect((await pending).ok).toBe(true);
});
