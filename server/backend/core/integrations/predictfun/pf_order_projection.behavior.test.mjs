import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const labels=vi.hoisted(()=>({resolve:vi.fn(),bare:vi.fn(),market:vi.fn()}));
vi.mock('./pf_order_labels.js',()=>({resolvePfOrderLabels:labels.resolve,isBarePfItemLabel:labels.bare,extractPfMarketIdHint:labels.market}));
vi.mock('./pf_wallet_events.js',()=>({ensureHouseWalletEventsStarted:vi.fn(),getHouseWalletSettlementHint:vi.fn(),officialStubFromWalletHint:vi.fn(),waitForHouseWalletSettlementHint:vi.fn(),attachWalletFeeToOfficial:vi.fn()}));
import * as orders from './pf_orders.js';
beforeEach(()=>{vi.resetAllMocks();labels.resolve.mockReturnValue({match:'readable match',bet:'readable bet',item:'readable item'});labels.bare.mockReturnValue(true);labels.market.mockReturnValue('hint');vi.spyOn(Date,'now').mockReturnValue(12345);});
afterEach(()=>vi.restoreAllMocks());
describe('PF order projection characterization',()=>{
  it.each([
    ['FILLED','none','filled',true],[' filled ','none','filled',true],['OPEN','pending','timeout',false],['CANCELLED','reject','unfilled',true],['EXPIRED','reject','unfilled',true],['INVALIDATED','reject','unfilled',true],['REJECTED','pending','timeout',false],['','pending','timeout',false],[null,'pending','timeout',false],[undefined,'pending','timeout',false],[0,'pending','timeout',false],[false,'pending','timeout',false],
  ])('preserves official status %s', (input,status,settlement,terminal)=>{
    expect(orders.mapPredictOfficialStatusToVenue(input)).toBe(status);expect(orders.settlementFromPredictOfficialStatus(input)).toBe(settlement);expect(orders.isPredictOfficialTerminal(input)).toBe(terminal);
  });
  it.each(['none','pending','',undefined,null,'NONE','PENDING','win','lose','return','reject',' pending '])('preserves internal status whitespace and case: %s',value=>{
    expect(orders.isOpenChangmenOrderStatus(value)).toBe(['none','pending',''].includes(String(value??'').toLowerCase()));
  });
  it.each([undefined,null,false,0,'hash',{}, {id:' id ',hash:' top ',order:{hash:' nested '}},{id:0,hash:'top',order:{hash:''}},{hash:' top '},{id:' id '},{order:{hash:0}},{order:null,hash:' top '}])('preserves hash and API-id precedence: %s',row=>{
    const object=!!row&&typeof row==='object';expect(orders.extractPredictOrderHash(row)).toBe(object?String(row.order?.hash??row.hash??'').trim():'');expect(orders.extractPredictOrderId(row)).toBe(object?String(row.id??row.order?.hash??'').trim():'');
  });
  it.each([undefined,null,false,0,'',{}, {amountWei:'0'}, {amountWei:' 01 '},{amountWei:'-1'},{amountWei:'1.0'},{amount:'2'},{amountWei:'',amount:'3'},{amountWei:null,amount:'4'},{amountWei:1n}])('preserves wallet fee signal: %s',fee=>{
    const wei=fee&&typeof fee==='object'?String(fee.amountWei??fee.amount??'').trim():'';expect(orders.hasWalletFeeSignal({pfWalletFee:fee})).toBe(/^\d+$/.test(wei)&&BigInt(wei)>0n);
  });
  it('preserves nullish fee-source precedence over a valid lower-priority fee',()=>{
    expect(orders.hasWalletFeeSignal({pfWalletFee:false,fee:{amountWei:'3'}})).toBe(false);expect(orders.hasWalletFeeSignal({pfWalletFee:null,fee:{amountWei:'3'}})).toBe(true);
  });
  it.each(['reject','pending','win','lose','return','none','WIN',' win ','',undefined])('preserves RDS status conversion: %s',status=>{
    const s=String(status??'').toLowerCase();expect(orders.mapPredictOrderToVenueOrder(null,{status}).status).toBe(['reject','pending','win','lose','return'].includes(s)?s:'none');
  });
  it.each([0,false,'',null,undefined,'OPEN','FILLED'])('preserves official status nullish precedence: %s',status=>{
    expect(orders.mapPredictOrderToVenueOrder({status},{status:'win'}).status).toBe(status!=null?orders.mapPredictOfficialStatusToVenue(status):'win');
  });
  it('preserves hash, ID, number aliases, labels and fixed fields',()=>{
    const result=orders.mapPredictOrderToVenueOrder({id:'api',order:{hash:' hash ',tokenId:' token '},marketId:' market ',status:'FILLED',amountFilled:0},{orderId:'stored',Odds:'2.5',BetMoney:'10',CreateAt:5,Money:'4',Match:'old match',Bet:'old bet',Item:'old item',Link:'8'});
    expect(result).toMatchObject({provider:'PredictFun',orderId:'hash',odds:2.5,betMoney:10,createAt:5,money:4,status:'none',reward:0,game:'',match:'readable match',bet:'readable bet',item:'readable item',link:8,pfMarketId:'market',pfTokenId:'token',pfApiOrderId:'api',pfAmountFilled:'0'});
    expect(labels.resolve).toHaveBeenCalledWith({marketId:'market',tokenId:'token',match:'old match',bet:'old bet',item:'old item'});
  });
  it('keeps empty stored identifiers blocking the existing item/match hint fallback',()=>{
    const result=orders.mapPredictOrderToVenueOrder(null,{match:'PF #17',item:'123'});expect(result.pfTokenId).toBeUndefined();expect(result.pfMarketId).toBeUndefined();expect(labels.bare).not.toHaveBeenCalled();expect(labels.market).not.toHaveBeenCalled();
  });
  it.each([0,-1,'','bad',Infinity,NaN])('preserves numeric timestamp and amount fallback: %s',value=>{
    const result=orders.mapPredictOrderToVenueOrder(null,{createAt:value,odds:value,betMoney:value});expect(result.createAt).toBe(Number(value)||12345);expect(result.odds).toBe(Number(value)||0);expect(result.betMoney).toBe(Number(value)||0);
  });
  it.each([-1,0,0.5,1,2,'0.2','bad',Infinity])('preserves bounded book price and finite link: %s',value=>{
    const result=orders.mapPredictOrderToVenueOrder(null,{pfBookPrice:value,link:value});const n=Number(value);expect(result.pfBookPrice).toBe(Number.isFinite(n)&&n>0&&n<1?n:undefined);expect(result.link).toBe(Number.isFinite(n)&&n!==0?n:undefined);
  });
  it.each([null,undefined,0,-1,2,'2',Infinity,'bad'])('preserves share and fee field numeric rules: %s',value=>{
    const result=orders.mapPredictOrderToVenueOrder(null,{pfShares:value,pfHoldShares:value,pfFeeUsdt:value,pfFeeRateBps:value});const n=Number(value);expect(result.pfShares).toBe(n>0?n:undefined);expect(result.pfHoldShares).toBe(n>0?n:undefined);expect(result.pfFeeUsdt).toBe(value!=null&&Number.isFinite(n)?n:undefined);expect(result.pfFeeRateBps).toBe(Number.isFinite(n)&&n>=0?n:undefined);
  });
  it.each(['SHARES','COLLATERAL','shares','',null])('preserves exact fee-type values: %s',value=>{
    expect(orders.mapPredictOrderToVenueOrder(null,{pfFeeType:value}).pfFeeType).toBe(value==='SHARES'||value==='COLLATERAL'?value:undefined);
  });
  it('preserves getter failure identity and avoids reading later fields',()=>{
    const failure=Error('hash getter');const row={get order(){throw failure;}};expect(()=>orders.extractPredictOrderHash(row)).toThrow(failure);expect(labels.resolve).not.toHaveBeenCalled();
  });
});
