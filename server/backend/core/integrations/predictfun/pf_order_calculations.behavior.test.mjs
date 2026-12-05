import {describe,expect,it,vi} from 'vitest';
vi.mock('./pf_api.js',()=>Object.fromEntries(['fetchPredictMarket','fetchPredictOrderbook','predictFunPost','predictFunGet'].map(name=>[name,()=>{throw Error('Unexpected HTTP');}])));
vi.mock('./pf_wallet_events.js',()=>({ensureHouseWalletEventsStarted(){throw Error('Unexpected wallet startup');}}));
vi.mock('./house_credentials.js',()=>Object.fromEntries(['resolvePredictFunApiBase','resolvePredictFunHouseCredentials','resolvePfHouseMaxStakeUsdt'].map(name=>[name,()=>{throw Error('Unexpected credential read');}])));
import {isValidPredictClobPrice,weiToDecimal18,decimal18ToWei,isPredictFunOrderAccepted,estimatePfSharesWei} from './pf_order_service.js';
describe('PF order service pure calculations characterization',()=>{
  it.each([undefined,null,false,true,0,-1,1,2,0.5,'0.5',NaN,Infinity,-Infinity,0n,[],{},new Number(0.5)])('preserves strict numeric CLOB price acceptance: %s',value=>{
    expect(isValidPredictClobPrice(value)).toBe(typeof value==='number'&&Number.isFinite(value)&&value>0&&value<1);
  });
  it.each([[undefined,0],[null,0],['',0],['bad',0],['1.5',0],[1.5,0],['0',0],[0n,0],[1n,1e-18],['1000000000000000000',1],[-1000000000000000000n,-1],['0x10',16/1e18],[' 2 ',2e-18],[false,0],[Infinity,0]])('preserves wei conversion: %s', (raw,expected)=>{
    expect(weiToDecimal18(raw)).toBe(expected);
  });
  it('wei conversion catches user conversion errors',()=>{
    expect(weiToDecimal18({toString(){throw Error('conversion');}})).toBe(0);
  });
  it.each([0,-1,null,undefined,false,'',' ',NaN,Infinity,'bad'])('decimal conversion rejects invalid shares: %s',amount=>{
    expect(()=>decimal18ToWei(amount)).toThrow(`无效份额 ${amount}`);
  });
  it.each([1,'1',true,1n,0.1,1e-18,4e-19,6e-19,1.23456789])('decimal conversion preserves Number/round/BigInt semantics: %s',amount=>{
    expect(decimal18ToWei(amount)).toBe(BigInt(Math.round(Number(amount)*1e18)));
  });
  it('decimal conversion retains Number overflow and Symbol failures',()=>{
    expect(()=>decimal18ToWei(Number.MAX_VALUE)).toThrow(RangeError);expect(()=>decimal18ToWei(Symbol('amount'))).toThrow(TypeError);
  });
  it.each([undefined,null,false,0,{}, {success:false,data:{orderId:'id'}},{success:'false',data:{orderId:'id'}},{success:true},{success:true,data:null},{success:true,data:{orderId:''}},{success:true,data:{orderId:' '}},{success:true,data:{orderId:0}},{success:true,data:{orderId:false}},{success:true,data:{orderId:' id '}}])('preserves success truthiness and order-id nullish conversion: %s',result=>{
    expect(isPredictFunOrderAccepted(result)).toBe(Boolean(result?.success&&String(result.data?.orderId??'').trim().length>0));
  });
  it('does not read order data on an unsuccessful response',()=>{
    const get=vi.fn(()=>{throw Error('data getter');});expect(isPredictFunOrderAccepted({success:false,get data(){return get();}})).toBe(false);expect(get).not.toHaveBeenCalled();
  });
  it('preserves a successful response getter failure',()=>{
    const failure=Error('data getter');expect(()=>isPredictFunOrderAccepted({success:true,get data(){throw failure;}})).toThrow(failure);
  });
  it.each([[0,0.5],[-1,0.5],[null,0.5],[undefined,0.5],[NaN,0.5],[10,0],[10,1],[10,-1],[10,Infinity],[10,NaN]])('invalid stake or price retains zero shares: %s / %s',(stake,price)=>{
    expect(estimatePfSharesWei(stake,price)).toBe(0n);
  });
  it.each([[10,0.5],['10','0.5'],[true,0.5],[1n,0.25],[1e-18,0.5],[0.1,0.3]])('share estimate retains division and rounding: %s / %s',(stake,price)=>{
    expect(estimatePfSharesWei(stake,price)).toBe(BigInt(Math.round((Number(stake)/Number(price))*1e18)));
  });
  it('share estimate preserves infinite-stake conversion failure',()=>{
    expect(()=>estimatePfSharesWei(Infinity,0.5)).toThrow('无效份额 Infinity');
  });
  it('share estimate reads stake before price, including when the stake is invalid',()=>{
    const trace=[],stake={valueOf(){trace.push('stake');return 0;}},price={valueOf(){trace.push('price');return 0.5;}};expect(estimatePfSharesWei(stake,price)).toBe(0n);expect(trace).toEqual(['stake','price']);
  });
});
