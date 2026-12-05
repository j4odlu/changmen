import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const p=vi.hoisted(()=>({base:vi.fn(),key:vi.fn(),jwt:vi.fn(),sockets:[],failConstruct:false,failClose:false}));
vi.mock('./house_credentials.js',()=>({resolvePredictFunApiBase:p.base,resolvePredictFunApiKey:p.key}));
vi.mock('./pf_house_session.js',()=>({fetchPredictFunHouseOrderJwt:p.jwt}));
vi.mock('ws',async()=>{const {EventEmitter}=await import('node:events');return{default:class extends EventEmitter{
  static OPEN=1;static CONNECTING=0;
  constructor(url,options){super();if(p.failConstruct)throw Error('synthetic connect');this.url=url;this.options=options;this.readyState=0;this.sent=[];this.closed=false;p.sockets.push(this);}
  send(message){this.sent.push(message);}
  close(){this.closed=true;if(p.failClose)throw Error('synthetic close');this.readyState=3;this.emit('close');}
}};});
import * as wallet from './pf_wallet_events.js';
const cancel=(hash='hash',id='api')=>({type:'orderCancelled',orderHash:hash,orderId:id});
const fill=(fee=true)=>({type:'orderTransactionSuccess',orderHash:'hash',orderId:'api',fill:{executedSizeWei:'10',executedValueWei:'20'},...(fee?{fee:{amountWei:'1',type:'COLLATERAL'}}:{})});
const flush=async()=>{for(let n=0;n<8;n++)await Promise.resolve();};
const connect=async()=>{wallet.ensureHouseWalletEventsStarted();await flush();return p.sockets.at(-1);};
beforeEach(()=>{wallet._resetHouseWalletEventsForTests();vi.resetAllMocks();vi.useFakeTimers();vi.setSystemTime(1000);vi.stubEnv('PF_HOUSE_SKIP_WALLET_EVENTS','');vi.stubEnv('PREDICT_FUN_WS_URL','');p.sockets=[];p.failConstruct=false;p.failClose=false;p.base.mockReturnValue('https://synthetic.invalid');p.key.mockReturnValue('synthetic-key');p.jwt.mockResolvedValue({jwt:' jwt '});vi.spyOn(console,'info').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{wallet._resetHouseWalletEventsForTests();vi.clearAllTimers();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllEnvs();});
describe('PF wallet runtime characterization with synthetic sockets',()=>{
  it.each(['1',' 1 '])('skip flag avoids all transport reads: %s',async value=>{
    vi.stubEnv('PF_HOUSE_SKIP_WALLET_EVENTS',value);await connect();expect(p.key).not.toHaveBeenCalled();expect(p.jwt).not.toHaveBeenCalled();expect(p.sockets).toHaveLength(0);
  });
  it.each(['','0','true'])('other skip values retain startup: %s',async value=>{
    vi.stubEnv('PF_HOUSE_SKIP_WALLET_EVENTS',value);expect(await connect()).toBeDefined();expect(p.jwt).toHaveBeenCalledOnce();
  });
  it('repeated ensure calls keep a single connection attempt',async()=>{
    await connect();await connect();expect(p.sockets).toHaveLength(1);expect(p.key).toHaveBeenCalledOnce();
  });
  it.each(['',undefined,null,false,0])('missing API key stops without JWT or retry: %s',async key=>{
    p.key.mockReturnValue(key);await connect();expect(p.jwt).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);p.key.mockReturnValue('restored');await connect();expect(p.sockets).toHaveLength(0);
  });
  it.each([['https://main.invalid','wss://ws.predict.fun/ws'],['https://testnet.invalid','wss://ws-testnet.predict.fun/ws'],['https://TESTNET.invalid','wss://ws.predict.fun/ws']])('retains chain URL selection: %s',async(base,url)=>{
    p.base.mockReturnValue(base);const socket=await connect();expect(socket.url).toBe(url+'?apiKey=synthetic-key');
  });
  it.each([' wss://synthetic.invalid/ws ','wss://synthetic.invalid/ws?existing=1'])('retains configured URL trimming and query joining: %s',async url=>{
    vi.stubEnv('PREDICT_FUN_WS_URL',url);p.key.mockReturnValue('a/b ?');const socket=await connect();expect(socket.url).toBe(url.trim()+(url.includes('?')?'&':'?')+'apiKey=a%2Fb%20%3F');expect(socket.options).toEqual({headers:{'x-api-key':'a/b ?'}});expect(p.base).not.toHaveBeenCalled();
  });
  it('open sends a trimmed subscription and request ids keep increasing across resets',async()=>{
    let socket=await connect();socket.readyState=1;socket.emit('open');const first=JSON.parse(socket.sent[0]);expect(first).toMatchObject({method:'subscribe',params:['predictWalletEvents/jwt']});wallet._resetHouseWalletEventsForTests();socket=await connect();socket.readyState=1;socket.emit('open');expect(JSON.parse(socket.sent[0]).requestId).toBe(first.requestId+1);
  });
  it.each(['',' ',null,undefined])('blank JWT skips subscription after socket open: %s',async jwt=>{
    p.jwt.mockResolvedValue({jwt});const socket=await connect();socket.readyState=1;socket.emit('open');expect(socket.sent).toEqual([]);
  });
  it.each([0,1])('heartbeat replies only when socket state is OPEN: %s',async readyState=>{
    const socket=await connect();socket.readyState=readyState;socket.emit('message',JSON.stringify({type:'M',topic:'heartbeat',data:{ping:1}}));expect(socket.sent).toEqual(readyState===1?[JSON.stringify({method:'heartbeat',data:{ping:1}})]:[]);
  });
  it.each(['bad json','','null','false','{}'])('malformed or irrelevant messages leave the cache empty: %s',async message=>{
    const socket=await connect();socket.emit('message',message);expect(wallet.getHouseWalletSettlementHint('hash')).toBeNull();
  });
  it('accepts buffer messages and M-wrapped wallet data through the actual parser',async()=>{
    const socket=await connect();socket.emit('message',Buffer.from(JSON.stringify({type:'M',topic:'wallet',data:fill()})));expect(wallet.getHouseWalletSettlementHint('HASH').feeAmountWei).toBe('1');expect(wallet.getHouseWalletSettlementHint('api').settlement).toBe('filled');
  });
  it.each(['orderAccepted','orderTransactionSubmitted'])('pending event cannot downgrade a cached terminal: %s',type=>{
    const terminal=wallet._ingestWalletEventForTests(cancel());wallet._ingestWalletEventForTests({type,orderHash:'hash',orderId:'api'});expect(wallet.getHouseWalletSettlementHint('hash')).toBe(terminal);
  });
  it('fee-bearing fill upgrades a fill and a fee-less fill cannot replace it',()=>{
    wallet._ingestWalletEventForTests(fill(false));const upgraded=wallet._ingestWalletEventForTests(fill(true));wallet._ingestWalletEventForTests(fill(false));expect(wallet.getHouseWalletSettlementHint('hash')).toBe(upgraded);
  });
  it('a later rejected terminal can replace a filled terminal',()=>{
    wallet._ingestWalletEventForTests(fill());const rejected=wallet._ingestWalletEventForTests(cancel());expect(wallet.getHouseWalletSettlementHint('hash')).toBe(rejected);
  });
  it.each([600000,600001])('cache expiration keeps its strict boundary: %s',delta=>{
    const hint=wallet._ingestWalletEventForTests(cancel());vi.setSystemTime(1000+delta);expect(wallet.getHouseWalletSettlementHint('hash')).toBe(delta===600000?hint:null);
  });
  it('ignored pending events do not refresh the old terminal timestamp',()=>{
    wallet._ingestWalletEventForTests(cancel());vi.setSystemTime(600000);wallet._ingestWalletEventForTests({type:'orderAccepted',orderHash:'hash',orderId:'api'});vi.setSystemTime(601001);expect(wallet.getHouseWalletSettlementHint('hash')).toBeNull();
  });
  it.each([undefined,null,'',' '])('blank wait key resolves null without a timer: %s',async key=>{
    expect(await wallet.waitForHouseWalletSettlementHint(key)).toBeNull();expect(vi.getTimerCount()).toBe(0);
  });
  it('a cached terminal wait resolves the original hint reference',async()=>{
    const hint=wallet._ingestWalletEventForTests(cancel());expect(await wallet.waitForHouseWalletSettlementHint(' HASH ')).toBe(hint);expect(vi.getTimerCount()).toBe(0);
  });
  it.each([[undefined,8000],[0,50],[-1,50],[1,50],[75,75]])('wait timeout preserves minimum/default: %s',async(timeout,elapsed)=>{
    const promise=wallet.waitForHouseWalletSettlementHint('hash',timeout);await vi.runAllTimersAsync();expect(await promise).toBeNull();expect(Date.now()).toBe(1000+elapsed);
  });
  it('pending hints do not wake waiters; terminal hints wake hash and id waiters and cancel timers',async()=>{
    const hash=wallet.waitForHouseWalletSettlementHint('HASH',100),id=wallet.waitForHouseWalletSettlementHint('api',100);wallet._ingestWalletEventForTests({type:'orderAccepted',orderHash:'hash',orderId:'api'});expect(vi.getTimerCount()).toBe(2);const terminal=wallet._ingestWalletEventForTests(fill());expect(await hash).toBe(terminal);expect(await id).toBe(terminal);expect(vi.getTimerCount()).toBe(0);
  });
  it('reset clears waiters while their existing timeout still resolves null',async()=>{
    const promise=wallet.waitForHouseWalletSettlementHint('hash',50);wallet._resetHouseWalletEventsForTests();expect(vi.getTimerCount()).toBe(1);wallet._ingestWalletEventForTests(cancel());await vi.runAllTimersAsync();expect(await promise).toBeNull();
  });
  it('JWT failures retry after the existing 5000ms delay',async()=>{
    p.jwt.mockRejectedValueOnce(Error('synthetic JWT'));await connect();expect(p.sockets).toHaveLength(0);expect(vi.getTimerCount()).toBe(1);await vi.advanceTimersByTimeAsync(4999);expect(p.jwt).toHaveBeenCalledOnce();await vi.advanceTimersByTimeAsync(1);expect(p.jwt).toHaveBeenCalledTimes(2);expect(p.sockets).toHaveLength(1);
  });
  it('constructor failures keep the same reconnect delay',async()=>{
    p.failConstruct=true;await connect();expect(vi.getTimerCount()).toBe(1);p.failConstruct=false;await vi.advanceTimersByTimeAsync(5000);expect(p.sockets).toHaveLength(1);
  });
  it('duplicate close callbacks coalesce reconnect scheduling',async()=>{
    const socket=await connect();socket.readyState=3;socket.emit('close');socket.emit('close');expect(vi.getTimerCount()).toBe(1);await vi.advanceTimersByTimeAsync(5000);expect(p.sockets).toHaveLength(2);
  });
  it('reset removes socket listeners and cancels reconnect',async()=>{
    const socket=await connect();socket.emit('close');wallet._resetHouseWalletEventsForTests();expect(vi.getTimerCount()).toBe(0);await vi.advanceTimersByTimeAsync(5000);expect(p.sockets).toHaveLength(1);
  });
  it('reset closes a live socket after removing its listeners',async()=>{
    const socket=await connect();p.failClose=true;expect(()=>wallet._resetHouseWalletEventsForTests()).not.toThrow();expect(socket.closed).toBe(true);expect(socket.eventNames()).toEqual([]);expect(vi.getTimerCount()).toBe(0);
  });
  it('reset during JWT acquisition still allows the existing in-flight connection to finish',async()=>{
    let resolve;p.jwt.mockReturnValueOnce(new Promise(done=>{resolve=done;}));wallet.ensureHouseWalletEventsStarted();wallet._resetHouseWalletEventsForTests();resolve({jwt:'late'});await flush();expect(p.sockets).toHaveLength(1);
  });
});
