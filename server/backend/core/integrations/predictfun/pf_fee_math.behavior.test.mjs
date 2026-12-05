import { describe, expect, it } from 'vitest';
import { extractPfFeeFromOfficial, decimalSharesToWei, weiToSharesDecimal, computePfHoldSharesWei, computePfHoldShares, netSellProceedsAfterCollateralFee, computeChangmenPfFeeAmount, computeChangmenPfFeeUsdt, applyChangmenBuyFeeToHoldShares, netSellProceedsAfterChangmenFee, resolvePfFeeSavePatch } from './pf_fee.js';
const W=10n**18n;
describe('PF fee math original behavior', () => {
  it.each([null,undefined,{}, {pfWalletFee:false,fee:{amountWei:'1'}}, {fee:{amountWei:'-1'}},{fee:{amountWei:'1.5'}}])('retains empty fee extraction for %s', official => expect(extractPfFeeFromOfficial(official)).toEqual({}));
  it('prefers wallet fee over official fee and preserves the amount alias', () => { expect(extractPfFeeFromOfficial({pfWalletFee:{amountWei:null,amount:' 001 ',type:'shares'},fee:{amountWei:'2'}})).toEqual({amountWei:'001',type:'SHARES'}); expect(extractPfFeeFromOfficial({fee:{amountWei:0,type:' SHARES '}})).toEqual({amountWei:'0',type:'COLLATERAL',usdt:0}); });
  it.each([['0',0n],[' 1.25 ',1250000000000000000n],['001.5',1500000000000000000n],['1.1234567890123456789',1123456789012345678n],[2n,2n*W]])('retains exact decimal truncation for %s', (value,expected) => expect(decimalSharesToWei(value)).toBe(expected));
  it.each([undefined,null,'','.5','1.','-1','+1','1e2',1e-7])('rejects decimal representation %s', value => expect(()=>decimalSharesToWei(value)).toThrow());
  it.each([[undefined,0],[null,0],['bad',0],['1.5',0],[W,1],[-1250000000000000000n,-1.25],['9'.repeat(400),Infinity]])('retains wei conversion for %s', (value,expected) => expect(weiToSharesDecimal(value)).toBe(expected));
  it('catches wei string conversion failure but propagates decimal conversion failure', () => { const failure=Error('synthetic coercion'),value={toString(){throw failure;}}; expect(weiToSharesDecimal(value)).toBe(0); expect(()=>decimalSharesToWei(value)).toThrow(failure); });
  it.each([
    [{pfSharesWei:String(10n*W),pfShares:99},10n*W],
    [{pfSharesWei:'0',pfShares:5},5n*W],
    [{pfSharesWei:'bad',pfShares:'1.25'},1250000000000000000n],
    [{pfShares:1e-7},undefined],
    [{pfSharesWei:String(10n*W),pfFeeType:'SHARES',pfFeeAmountWei:String(W)},9n*W],
    [{pfSharesWei:String(W),pfFeeType:'SHARES',pfFeeAmountWei:String(W)},undefined],
    [{pfSharesWei:String(W),pfFeeType:'SHARES',pfFeeAmountWei:String(2n*W)},undefined],
    [{pfSharesWei:String(W),pfFeeType:'COLLATERAL',pfFeeAmountWei:String(W)},W],
    [{pfSharesWei:String(W),pfFeeType:' SHARES ',pfFeeAmountWei:String(W)},W],
    [{pfSharesWei:String(W),pfFeeType:'SHARES',pfFeeAmountWei:'bad'},W],
    [{pfSharesWei:String(W),pfSide:'SELL'},undefined],
    [{pfSharesWei:String(W),pfSide:' sell '},W],
  ])('retains hold calculation for %s', (input,expected) => expect(computePfHoldSharesWei(input)).toBe(expected));
  it('does not read shares for sell-side rows', () => { expect(computePfHoldSharesWei({pfSide:'sell',get pfSharesWei(){throw Error('unused shares');}})).toBeUndefined(); });
  it('filters nonfinite decimal holds but preserves existing patch behavior', () => { const huge='9'.repeat(400); expect(computePfHoldShares({pfSharesWei:huge})).toBeUndefined(); const patch=resolvePfFeeSavePatch(null,null,{pfSharesWei:huge}); expect(patch.pfHoldSharesWei).toBe(huge); expect(patch.pfHoldShares).toBe(Infinity); });
  it.each([
    [10,{pfFeeType:'COLLATERAL',pfFeeUsdt:2},8],
    [10,{type:'COLLATERAL',amountWei:String(W)},9],
    [10,{pfFeeType:'SHARES',pfFeeUsdt:2},10],
    [10,{pfFeeType:' COLLATERAL ',pfFeeUsdt:2},10],
    [1,{pfFeeType:'COLLATERAL',pfFeeUsdt:2},0],
    [10,{pfFeeType:'COLLATERAL',pfFeeUsdt:0,pfFeeAmountWei:String(W)},9],
    [10,{pfFeeType:'',type:'COLLATERAL',usdt:2},10],
    [Infinity,{type:'COLLATERAL'},0],[-1,null,0],
  ])('retains net collateral proceeds for %s', (gross,fee,expected) => expect(netSellProceedsAfterCollateralFee(gross,fee)).toBe(expected));
  it.each([[100,100,1],[100,100.9,1],[100,20000,100],[10,0.9,0],[10,0,0],[10,-1,0],[0,100,0],[Infinity,100,0],[10,Infinity,0],[13.5,200,0.27]])('retains historical bps math for %s / %s', (amount,bps,expected) => { expect(computeChangmenPfFeeAmount(amount,bps)).toBe(expected); expect(computeChangmenPfFeeUsdt(amount,bps)).toBe(expected); });
  it('keeps zero current fee behavior and six-place net rounding', () => { expect(applyChangmenBuyFeeToHoldShares(1.23456789,0)).toEqual({holdShares:1.234568,changmenCodeFeeShares:0,changmenCodeFeeRateBps:0}); expect(netSellProceedsAfterChangmenFee(1.23456789,0)).toEqual({proceedsUsdt:1.234568,changmenCodeFeeUsdt:0,changmenCodeFeeRateBps:0}); });
  it('preserves fee metadata for invalid base amounts', () => { expect(applyChangmenBuyFeeToHoldShares(-1,123.9)).toEqual({holdShares:0,changmenCodeFeeShares:0,changmenCodeFeeRateBps:123}); expect(netSellProceedsAfterChangmenFee(NaN,20000)).toEqual({proceedsUsdt:0,changmenCodeFeeUsdt:0,changmenCodeFeeRateBps:10000}); });
  it('preserves repeated rate coercions rather than caching them', () => { let reads=0; const rate={valueOf(){reads++;return 100;}}; applyChangmenBuyFeeToHoldShares(10,rate); expect(reads).toBe(3); reads=0; netSellProceedsAfterChangmenFee(10,rate); expect(reads).toBe(3); });
  it('prefers official fee, including string zero, over stored values', () => { expect(resolvePfFeeSavePatch({pfWalletFee:{amountWei:'0',type:'SHARES'}},{pfFeeAmountWei:'9',pfFeeType:'COLLATERAL',pfFeeUsdt:4},{pfShares:2})).toEqual({pfFeeAmountWei:'0',pfFeeType:'SHARES',pfHoldSharesWei:String(2n*W),pfHoldShares:2}); });
  it('retains stored uppercase aliases and stored zero USDT', () => { expect(resolvePfFeeSavePatch(null,{PfFeeAmountWei:String(W),PfFeeType:'COLLATERAL',PfFeeUsdt:0,PfShares:3})).toEqual({pfFeeAmountWei:String(W),pfFeeType:'COLLATERAL',pfFeeUsdt:0,pfHoldSharesWei:String(3n*W),pfHoldShares:3}); });
  it('preserves invalid stored fee strings without inventing a USDT field', () => { expect(resolvePfFeeSavePatch(null,{pfFeeAmountWei:' bad ',pfFeeType:'SHARES',pfShares:2})).toEqual({pfFeeAmountWei:'bad',pfFeeType:'SHARES',pfHoldSharesWei:String(2n*W),pfHoldShares:2}); });
  it('does not fall back to stored shares after an explicit zero or blank option', () => { expect(resolvePfFeeSavePatch(null,{pfShares:10,pfSharesWei:String(10n*W)},{pfShares:0,pfSharesWei:''})).toEqual({}); });
  it('uses stored shares for nullish options and exact wei ahead of decimal shares', () => { expect(resolvePfFeeSavePatch(null,{pfShares:10,pfSharesWei:String(10n*W)},{pfShares:null,pfSharesWei:null}).pfHoldShares).toBe(10); expect(resolvePfFeeSavePatch(null,null,{pfShares:99,pfSharesWei:String(2n*W)}).pfHoldShares).toBe(2); });
  it('omits holds for sell rows without dropping fee fields', () => { expect(resolvePfFeeSavePatch({fee:{amountWei:String(W)}},{pfSide:'sell',pfShares:10})).toEqual({pfFeeAmountWei:String(W),pfFeeType:'COLLATERAL',pfFeeUsdt:1}); });
  it('retains null option failure after reading the official fee', () => { const calls=[]; expect(()=>resolvePfFeeSavePatch({get fee(){calls.push('officialFee');return null;}},null,null)).toThrow(TypeError); expect(calls).toEqual(['officialFee']); });
  it('does not mutate frozen source rows or options while preparing a patch', () => { const official=Object.freeze({fee:Object.freeze({amountWei:String(W),type:'SHARES'})}),row=Object.freeze({pfShares:10}),opts=Object.freeze({pfShares:5}); expect(resolvePfFeeSavePatch(official,row,opts).pfHoldShares).toBe(4); expect(row.pfShares).toBe(10); expect(opts.pfShares).toBe(5); });
});
