import { describe, expect, it } from 'vitest';
import { truncateShareUsdt, resolvePfMarketOutcome, resolvePfWinPayoutUsdt, computePfSettlement } from './pf_settle.js';
const market = extra => ({status:'RESOLVED',outcomes:[{onChainId:'home',status:'WON'},{onChainId:'away',status:'LOST'}],...extra});
describe('PF settlement calculations original behavior', () => {
  it.each([[undefined,0],[null,0],[false,0],['bad',0],[Infinity,0],[-Infinity,0],[-1,0],[0,0],['43.339',43.33],[44.125,44.12],[0.009,0],[1.9999999999999,2],[1e308,Infinity]])('retains share truncation for %s', (input,expected) => expect(truncateShareUsdt(input)).toBe(expected));
  it('propagates share conversion failure without swallowing it', () => { const failure=Error('synthetic number'); expect(()=>truncateShareUsdt({valueOf(){throw failure;}})).toThrow(failure); expect(()=>truncateShareUsdt(Symbol('raw'))).toThrow(TypeError); });
  it.each(['REGISTERED','OPEN','',null,undefined])('does not inspect token for unresolved market %s', status => { expect(resolvePfMarketOutcome(market({status}),{toString(){throw Error('unused token');}})).toBeNull(); });
  it.each([['home','win'],['away','lose'],['missing',null],['',null],['HOME',null],[' home ','win']])('retains token identity for %s', (token,expected) => expect(resolvePfMarketOutcome(market(),token)).toBe(expected));
  it('normalizes resolved market and outcome status while retaining case-sensitive token identity', () => { expect(resolvePfMarketOutcome(market({status:' resolved ',outcomes:[{onChainId:' token ',status:' won '}]}),'token')).toBe('win'); });
  it.each([null,{},'raw',[]])('rejects non-array or empty outcomes %s', outcomes => expect(resolvePfMarketOutcome(market({outcomes}),'home')).toBeNull());
  it('uses the first matching outcome and accepts its direct LOST state ahead of another winner', () => { expect(resolvePfMarketOutcome(market({outcomes:[{onChainId:'home',status:'LOST'},{onChainId:'home',status:'WON'}]}),'home')).toBe('lose'); });
  it('requires the selected token to exist before using winner fallback', () => { expect(resolvePfMarketOutcome(market({outcomes:[{onChainId:'home',status:'unknown'},{onChainId:'away',status:'WON'}]}),'home')).toBe('lose'); expect(resolvePfMarketOutcome(market({outcomes:[{onChainId:'away',status:'WON'}]}),'home')).toBeNull(); });
  it('retains null/sparse outcomes and unknown statuses', () => { expect(resolvePfMarketOutcome(market({outcomes:[null,undefined,,{onChainId:'home',status:'pending'}]}),'home')).toBeNull(); });
  it('does not read outcomes after an empty token', () => { expect(resolvePfMarketOutcome({status:'RESOLVED',get outcomes(){throw Error('unused outcomes');}},'')).toBeNull(); });
  it('retains repeated outcomes reads', () => { let reads=0; const input={status:'RESOLVED',get outcomes(){reads++;return [{onChainId:'home',status:'WON'}];}}; expect(resolvePfMarketOutcome(input,'home')).toBe('win'); expect(reads).toBe(2); });
  it.each([
    [{stakeUsdt:14.12,shares:43.339,bookPrice:0.32},43.33],
    [{stakeUsdt:14.12,bookPrice:0.32},44.12],
    [{stakeUsdt:14.12,shares:0,bookPrice:0.32},44.12],
    [{stakeUsdt:10,shares:1},1],
    [{stakeUsdt:'1.235'},1.24],
    [{stakeUsdt:10,bookPrice:0},10],
    [{stakeUsdt:10,bookPrice:1},10],
    [{stakeUsdt:-10,bookPrice:0.5},-10],
    [null,0], [undefined,0],
    [{stakeUsdt:Infinity,bookPrice:0.5},0],
    [{stakeUsdt:10,shares:1e308},Infinity],
  ])('retains win payout selection for %s', (input,expected) => expect(resolvePfWinPayoutUsdt(input)).toBe(expected));
  it('rounds stake before using a valid held-share payout', () => { const failure=Error('synthetic stake'); expect(()=>resolvePfWinPayoutUsdt({stakeUsdt:{valueOf(){throw failure;}},shares:10})).toThrow(failure); });
  it('does not read book price after valid shares in the direct payout helper', () => { expect(resolvePfWinPayoutUsdt({stakeUsdt:1,shares:10,get bookPrice(){throw Error('unused price');}})).toBe(10); });
  it('retains losing zero normalization and does not inspect options on loss', () => { const result=computePfSettlement(0,new Proxy({},{get(){throw Error('unused losing options');}}),'lose'); expect(Object.is(result.money,0)).toBe(true); expect(result).toEqual({status:'lose',money:0,balanceDelta:0,payout:0}); });
  it.each([null,undefined,false,0,2.5,'legacy',()=>({shares:99})])('ignores legacy non-object options %s', opts => expect(computePfSettlement(10,opts,'win')).toEqual({status:'win',money:0,balanceDelta:10,payout:10}));
  it.each([undefined,null,'LOSE',' lose ','unknown',false])('retains historical non-lose result branch for %s', result => expect(computePfSettlement(10,{shares:20},result)).toEqual({status:'win',money:10,balanceDelta:20,payout:20}));
  it('reads book price even when the settlement options already include valid shares', () => { const failure=Error('synthetic book price'); expect(()=>computePfSettlement(1,{shares:10,get bookPrice(){throw failure;}},'win')).toThrow(failure); });
  it('uses held shares rather than stake or legacy odds for a winning payout', () => { expect(computePfSettlement(20,{shares:10,bookPrice:0.5},'win')).toEqual({status:'win',money:-10,balanceDelta:10,payout:10}); });
  it('keeps source values and frozen options unchanged', () => { const opts=Object.freeze({shares:43.33075,bookPrice:0.32}); expect(computePfSettlement(14.12,opts,'win')).toEqual({status:'win',money:29.21,balanceDelta:43.33,payout:43.33}); expect(opts.shares).toBe(43.33075); });
});
