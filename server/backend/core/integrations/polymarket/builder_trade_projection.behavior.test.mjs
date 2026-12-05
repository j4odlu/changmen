import {expect,test} from 'vitest';
import {amountToNumber,normalizeBuilderTrade as normalize,summarizeBuilderTrades as summarize} from './builder_trade_projection.ts';

test.each([['1000000',1000000],['1000000.0',1000000],[' 5.88 ',5.88],['.5',0.5],['-2.5',-2.5],['1e3',0],['0x10',0],['+1',0],['',0],['bad',0],[Infinity,0],[NaN,0],[null,0],[false,0],[[],0],[1n,0],[Symbol.for('amount'),0]])('amount %s preserves decimal parser and units', (raw,expected)=>expect(amountToNumber(raw)).toBe(expected));
test('missing trade keeps existing zero/string/null projection',()=>{
  expect(normalize()).toEqual({id:'',tradeType:'',side:'',status:'',outcome:'',price:0,sizeShares:0,sizeUsdc:0,feeUsdc:0,builderFeeUsdc:0,displayFeeUsdc:0,maker:'',owner:'',market:'',assetId:'',transactionHash:'',matchTime:null,matchTimeIso:null,builder:''});
});
test('raw trade is not mutated and integer-looking amounts retain their unit',()=>{
  const raw=Object.freeze({id:47,tradeType:'TAKER',side:'BUY',status:'MATCHED',size:'10000',sizeUsdc:'5000',feeUsdc:'1000',builderFee:'0.5',price:'0.5'});const result=normalize(raw);
  expect(result.id).toBe('47');expect(result.sizeShares).toBe(10000);expect(result.sizeUsdc).toBe(5000);expect(result.feeUsdc).toBe(1000);expect(result.builderFeeUsdc).toBe(0.5);expect(result.displayFeeUsdc).toBe(0.5);expect(raw.sizeUsdc).toBe('5000');
});
test.each([[undefined,0.2],[null,0.2],[0,0.2],[-0.1,0.2],['bad',0.2],[Infinity,0.2],[0.1,0.1]])('builder fee %s keeps positive-only display precedence', (builderFee,expected)=>expect(normalize({feeUsdc:'0.2',builderFee}).displayFeeUsdc).toBe(expected));
test.each([[{},''],[{builder:'',builderCode:'ignored'},''],[{builder:null,builderCode:'fallback'},'fallback'],[{builder:0,builderCode:'ignored'},'0']])('builder aliases %j preserve nullish priority', (raw,expected)=>expect(normalize(raw).builder).toBe(expected));
test.each([['0x10',16],[Infinity,Infinity],['bad',0],[-1,-1],['',0]])('price %s keeps Number-or-zero conversion', (price,expected)=>expect(normalize({price}).price).toBe(expected));
test.each([[undefined,null,null],[null,0,'1970-01-01T00:00:00.000Z'],['',0,'1970-01-01T00:00:00.000Z'],[1,1000,'1970-01-01T00:00:01.000Z'],[-1,-1000,'1969-12-31T23:59:59.000Z'],[Infinity,null,null],['bad',null,null]])('match time %s keeps seconds conversion and ISO behavior', (matchTime,millis,iso)=>{
  const result=normalize({matchTime});expect(result.matchTime).toBe(millis);expect(result.matchTimeIso).toBe(iso);
});
test('finite out-of-range timestamp retains original RangeError',()=>expect(()=>normalize({matchTime:1e20})).toThrow(RangeError));
test('side and status strings retain exact case and spaces',()=>{
  const result=normalize({side:' buy ',status:'matched',maker:false,owner:0});expect(result.side).toBe(' buy ');expect(result.status).toBe('matched');expect(result.maker).toBe('false');expect(result.owner).toBe('0');
});
test('nullish trade properties are stringified without extra validation',()=>{
  const result=normalize({id:null,outcome:['a','b'],market:{},transactionHash:0});expect(result.id).toBe('');expect(result.outcome).toBe('a,b');expect(result.market).toBe('[object Object]');expect(result.transactionHash).toBe('0');
});
test('normalization getter failures remain observable',()=>{
  const failure=Error('synthetic getter');expect(()=>normalize({get size(){throw failure;}})).toThrow(failure);
});
test('summary returns original zero fields for empty sequence',()=>{
  expect(summarize([])).toEqual({tradeCount:0,volumeUsdc:0,feeUsdc:0,builderFeeUsdc:0,buyCount:0,sellCount:0,buyVolumeUsdc:0,sellVolumeUsdc:0,buyFeeUsdc:0,sellFeeUsdc:0,buyBuilderFeeUsdc:0,sellBuilderFeeUsdc:0});
});
test('unknown and non-uppercase sides contribute only to overall totals',()=>{
  const result=summarize([{side:'BUY',sizeUsdc:10,feeUsdc:1,builderFeeUsdc:0.1},{side:'SELL',sizeUsdc:5,feeUsdc:2,builderFeeUsdc:0.2},{side:'buy',sizeUsdc:3,feeUsdc:3,builderFeeUsdc:0.3},{side:'OTHER',sizeUsdc:2,feeUsdc:4,builderFeeUsdc:0.4}]);
  expect(result.tradeCount).toBe(4);expect(result.volumeUsdc).toBe(20);expect(result.feeUsdc).toBe(10);expect(result.buyCount).toBe(1);expect(result.sellCount).toBe(1);expect(result.buyVolumeUsdc).toBe(10);expect(result.sellVolumeUsdc).toBe(5);
});
test('summary keeps Number conversion distinct from strict decimal parser',()=>{
  const result=summarize([{side:'BUY',sizeUsdc:'1e3',feeUsdc:'0x10',builderFeeUsdc:true}]);expect(result.volumeUsdc).toBe(1000);expect(result.feeUsdc).toBe(16);expect(result.builderFeeUsdc).toBe(1);
});
test('summary preserves negative values and nonfinite Number results',()=>{
  const result=summarize([{side:'SELL',sizeUsdc:-5,feeUsdc:Infinity,builderFeeUsdc:'bad'}]);expect(result.volumeUsdc).toBe(-5);expect(result.feeUsdc).toBe(Infinity);expect(result.builderFeeUsdc).toBe(0);expect(result.sellFeeUsdc).toBe(Infinity);
});
test('summary does not mutate rows or skip null rows',()=>{
  const row=Object.freeze({side:'BUY',sizeUsdc:1});expect(summarize([row]).buyVolumeUsdc).toBe(1);expect(()=>summarize([null])).toThrow(TypeError);
});
test('summary getter failure retains original identity',()=>{
  const failure=Error('synthetic getter');expect(()=>summarize([{get feeUsdc(){throw failure;}}])).toThrow(failure);
});
test('summary uses sequence length as the existing trade count',()=>{
  const rows=[{side:'BUY',sizeUsdc:1}];rows[Symbol.iterator]=function*(){yield this[0];yield this[0];};const result=summarize(rows);expect(result.tradeCount).toBe(1);expect(result.buyCount).toBe(2);expect(result.volumeUsdc).toBe(2);
});
