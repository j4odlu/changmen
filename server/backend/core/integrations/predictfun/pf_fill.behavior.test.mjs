import { describe, expect, it } from 'vitest';
import { parsePredictQuantityToWei, extractBuyFillShares, hasBuyFillCostSignal, extractBuyFillCostUsdt, extractBuyNotionalUsdt, computePfNotionalUsdt, extractSellFill } from './pf_fill.js';
const wei = n => BigInt(n) * 10n ** 18n;
describe('PF fill parsing original behavior', () => {
  it.each([[undefined,0n],[null,0n],['',0n],[' ',0n],['0',0n],[' 25 ',25n],['25.5',25500000000000000000n],['.5',500000000000000000n],['1e2',0n],['1.0e2',100000000000000000000n],['-1',0n],['-1.0',0n],['+1',0n],['+1.0',1000000000000000000n],['NaN',0n],['Infinity',0n],[1n,1n],[false,0n]])('retains quantity parsing for %s', (input,expected) => expect(parsePredictQuantityToWei(input)).toBe(expected));
  it('propagates quantity string conversion failures outside the BigInt catch', () => { const failure=Error('synthetic toString'); expect(()=>parsePredictQuantityToWei({toString(){throw failure;}})).toThrow(failure); });
  it('retains decimal overflow RangeError', () => { expect(()=>parsePredictQuantityToWei('1.0e308')).toThrow(RangeError); });
  it.each([['0',0n],['0.0',0n],['invalid',0n],['-1',0n],[' ',wei(7)],[null,wei(7)],[undefined,wei(7)],['2.5',2500000000000000000n]])('retains explicit filled quantity %s', (amountFilled,expected) => { expect(extractBuyFillShares({amountFilled,order:{takerAmount:wei(7)}},wei(9)).sharesWei).toBe(expected); expect(extractSellFill({amountFilled,order:{makerAmount:wei(7)}},{fallbackSharesWei:wei(9)}).sharesWei).toBe(expected); });
  it('uses fallback shares only after missing official quantities', () => { expect(extractBuyFillShares(null,'-5').sharesWei).toBe(-5n); expect(extractSellFill(null,{fallbackSharesWei:'-5'}).sharesWei).toBe(-5n); expect(extractBuyFillShares({},'bad').sharesWei).toBe(0n); });
  it('reads both official quantities even when amountFilled is positive', () => { const failure=Error('synthetic taker getter'); expect(()=>extractBuyFillShares({amountFilled:'1',order:{get takerAmount(){throw failure;}}},'1')).toThrow(failure); });
  it('does not inspect fallback shares after a filled signal', () => { const fail={toString(){throw Error('unused fallback');}}; expect(extractBuyFillShares({amountFilled:'0'},fail).sharesWei).toBe(0n); expect(extractSellFill({amountFilled:'0'},{fallbackSharesWei:fail}).sharesWei).toBe(0n); });
  it.each([['4.5',true],['4',false],['0.0',false],['-4.5',false],['1.0e2',true],['1e2',false]])('retains human amount signal %s', (amount,expected) => expect(hasBuyFillCostSignal({amount})).toBe(expected));
  it('keeps nested executed-value aliases and nullish precedence', () => { expect(hasBuyFillCostSignal({fill:{executedValueWei:'1'}})).toBe(true); expect(hasBuyFillCostSignal({pfExecutedValueWei:'0',executedValueWei:'1',fill:{executedValueWei:'2'}})).toBe(false); expect(hasBuyFillCostSignal({pfExecutedValueWei:null,executedValueWei:'1'})).toBe(true); });
  it('returns a positive human signal before reading executed value', () => { expect(hasBuyFillCostSignal({amount:'1.5',get pfExecutedValueWei(){throw Error('unused signal');}})).toBe(true); });
  it.each([
    [{amount:'4.5',pfExecutedValueWei:wei(6),order:{makerAmount:wei(7)}},4.5],
    [{amount:'4',pfExecutedValueWei:wei(6),order:{makerAmount:wei(7)}},6],
    [{executedValueWei:wei(6),order:{makerAmount:wei(7)}},6],
    [{fill:{executedValueWei:wei(6)},order:{makerAmount:wei(7)}},6],
    [{order:{makerAmount:wei(7),takerAmount:wei(8)}},7],
    [{order:{side:'SELL',makerAmount:wei(7),takerAmount:wei(8)}},8],
    [{amountFilled:wei(7),order:{makerAmount:wei(7),takerAmount:wei(8)}},8],
    [{amountFilled:wei(7),order:{makerAmount:wei(7)}},9],
    [{order:{side:' SELL ',makerAmount:wei(7),takerAmount:wei(8)}},7],
  ])('retains buy cost priority for %s', (official,expected) => expect(extractBuyFillCostUsdt(official,9)).toBe(expected));
  it('excludes maker fallback without excluding executed-value signals', () => { expect(extractBuyFillCostUsdt({order:{makerAmount:wei(7)}},9,{excludeMakerAmount:true})).toBe(9); expect(extractBuyFillCostUsdt({pfExecutedValueWei:wei(6)},9,{excludeMakerAmount:'yes'})).toBe(6); });
  it('preserves fallback conversion and ledger rounding', () => { expect(extractBuyFillCostUsdt({},'1.005')).toBe(1); expect(extractBuyFillCostUsdt({},-2)).toBe(-2); expect(extractBuyFillCostUsdt({},Infinity)).toBe(Infinity); });
  it('reads null cost options only when maker fallback is needed', () => { expect(extractBuyFillCostUsdt({amount:'1.5'},0,null)).toBe(1.5); expect(()=>extractBuyFillCostUsdt({},0,null)).toThrow(TypeError); });
  it.each([
    [{shares:10,bookPrice:0.5},5], [{shares:'10',bookPrice:'0.5'},5],
    [{shares:10,bookPrice:0,fallbackUsdt:'1.235'},1.24],
    [{shares:10,bookPrice:1,fallbackUsdt:2},2], [{shares:0,bookPrice:0.5},undefined],
    [{shares:Infinity,bookPrice:0.5},undefined], [{fallbackUsdt:-1},undefined],
    [{fallbackUsdt:Infinity},undefined], [null,undefined], [undefined,undefined],
  ])('retains notional validation for %s', (input,expected) => expect(computePfNotionalUsdt(input)).toBe(expected));
  it('does not read notional fallback after valid shares and price', () => { expect(computePfNotionalUsdt({shares:10,bookPrice:0.5,get fallbackUsdt(){throw Error('unused fallback');}})).toBe(5); });
  it('retains maker notional ahead of options, and stub fallback to shares times price', () => { expect(extractBuyNotionalUsdt({amountFilled:wei(10),order:{makerAmount:wei(4)}},null)).toBe(4); expect(extractBuyNotionalUsdt({amountFilled:wei(10),order:{makerAmount:wei(10)}},{shares:10,bookPrice:0.5})).toBe(5); expect(()=>extractBuyNotionalUsdt({},null)).toThrow(TypeError); });
  it.each([1,'1','SELL','sell','Sell'])('retains sell side %s', side => expect(extractSellFill({order:{side}}).side).toBe('sell'));
  it.each([0,'0',' SELL ',null,undefined,true])('retains buy side for %s', side => expect(extractSellFill({order:{side}}).side).toBe('buy'));
  it('preserves sell proceeds priority independently of zero filled shares', () => { expect(extractSellFill({amountFilled:'0',amount:'4.5',order:{takerAmount:wei(7)}},{fallbackProceedsUsdt:9}).proceedsUsdt).toBe(4.5); expect(extractSellFill({amount:'4',order:{takerAmount:wei(7)}},{fallbackProceedsUsdt:9}).proceedsUsdt).toBe(7); });
  it('reads sell proceeds fallback before inspecting official data', () => { const failure=Error('synthetic fallback'); expect(()=>extractSellFill({get amountFilled(){throw Error('wrong priority');}},{get fallbackProceedsUsdt(){throw failure;}})).toThrow(failure); expect(()=>extractSellFill({},null)).toThrow(TypeError); });
  it('keeps repeated getter reads and blank raw filled representation', () => { let reads=0; const result=extractBuyFillShares({get amountFilled(){reads++;return ' ';},order:{takerAmount:'1'}},'2'); expect(reads).toBe(3); expect(result.amountFilledRaw).toBe(' '); expect(result.sharesWei).toBe(1n); });
});
