import {beforeEach,describe,expect,it,vi} from 'vitest';
const p=vi.hoisted(()=>({read:vi.fn(),strict:vi.fn(),base:vi.fn()}));
vi.mock('@changmen/db',()=>({fetchOrdersByPlayer:p.read,fetchOrdersByPlayerStrict:p.strict}));
vi.mock('../../account/order_store.js',()=>({rowToOrder:p.base}));
vi.mock('../../account/account_store.js',()=>({updatePlayerBalance(){throw Error('Unexpected balance write');},claimCreditPfPendingOrder(){throw Error('Unexpected credit');},getAccountsFromKv(){throw Error('Unexpected account cache');}}));
vi.mock('../../esport-api/store.js',()=>({default:{updateAccountForUser(){throw Error('Unexpected account update');},getAccountsForUser(){throw Error('Unexpected account read');}}}));
vi.mock('./pf_order_service.js',()=>({withHouseOrderLock(){throw Error('Unexpected order lock');}}));
import {loadPfOrders,loadPfOrdersStrict} from './pf_player_account.js';
const fieldStrings=['pfOrderHash','pfApiOrderId','pfMarketId','pfTokenId','pfSharesWei','pfSellState','pfSide','pfBuyOrderId','pfFeeAmountWei','pfSellOrderId','pfLedgerState'];
const fieldNumbers=['pfShares','pfHoldShares','pfNotionalUsdt','pfFillCostUsdt','pfBookPrice'];
beforeEach(()=>{vi.resetAllMocks();p.base.mockImplementation(row=>({OrderID:row.order_id,Status:row.status,PlayerID:row.player_id,baseOnly:true}));p.read.mockResolvedValue([]);p.strict.mockResolvedValue([]);});
const mapped=async raw=>{p.read.mockResolvedValue([{order_id:'key',status:'None',player_id:7,raw}]);return(await loadPfOrders(7,'owner'))[0];};
describe('PF stored order row characterization',()=>{
  it.each([undefined,null,false,0,'','raw',[]])('rejects non-object raw payload without parsing it: %s',async raw=>{
    const result=await mapped(raw);expect(result).toMatchObject({OrderID:'key',Status:'None',PlayerID:7,baseOnly:true});expect(result.pfUserSigned).toBeUndefined();expect(result.pfFeeRateBps).toBeUndefined();
  });
  it.each(fieldStrings)('retains raw truthiness and String conversion for %s',async field=>{
    for(const value of [undefined,null,false,0,'',true,1,' id ',[],{}])expect((await mapped({[field]:value}))[field]).toBe(value?String(value):undefined);
  });
  it.each(fieldNumbers)('retains nullish-only Number conversion for %s',async field=>{
    for(const value of [undefined,null,false,0,'',-1,'bad',Infinity,'2.5'])expect((await mapped({[field]:value}))[field]).toBe(value!=null?Number(value):undefined);
  });
  it.each([undefined,null,false,0,'',-1,'bad',Infinity,'2.5'])('fee USDT retains nullish and finite rules: %s',async value=>{
    expect((await mapped({pfFeeUsdt:value})).pfFeeUsdt).toBe(value!=null&&Number.isFinite(Number(value))?Number(value):undefined);
  });
  it.each(['pfFeeRateBps','pfSellProceeds','pfPendingCreditUsdt'])('retains nonnegative finite Number rules for %s',async field=>{
    for(const value of [undefined,null,false,0,'',-1,'bad',Infinity,'2.5']){const n=Number(value);expect((await mapped({[field]:value}))[field]).toBe(Number.isFinite(n)&&n>=0?n:undefined);}
  });
  it.each(['SHARES','COLLATERAL','shares','',null])('fee type remains exact: %s',async value=>{
    expect((await mapped({pfFeeType:value})).pfFeeType).toBe(value==='SHARES'||value==='COLLATERAL'?value:undefined);
  });
  it.each([true,false,'true',1,'1',undefined,null])('self-signed flag remains strictly true: %s',async value=>{
    expect((await mapped({pfUserSigned:value})).pfUserSigned).toBe(value===true?true:undefined);
  });
  it('refund timestamp remains raw and nullish-only',async()=>{
    for(const value of [undefined,null,false,0,'',{},' 123 '])expect((await mapped({pfRefundedAt:value})).pfRefundedAt).toBe(value??undefined);
  });
  it('overwrites only PF raw projection fields while retaining base fields',async()=>{
    p.base.mockReturnValue({baseOnly:true,pfShares:99,pfUserSigned:true});const result=await mapped({});expect(result.baseOnly).toBe(true);expect(Object.hasOwn(result,'pfShares')).toBe(true);expect(result.pfShares).toBeUndefined();expect(result.pfUserSigned).toBeUndefined();
  });
  it('keeps source rows and raw objects unchanged',async()=>{
    const raw=Object.freeze({pfUserSigned:true,pfShares:'2'}),row=Object.freeze({order_id:'x',raw});p.read.mockResolvedValue(Object.freeze([row]));expect((await loadPfOrders(7,'owner'))[0].pfShares).toBe(2);expect(raw.pfShares).toBe('2');expect(p.base).toHaveBeenCalledWith(row);
  });
  it.each([undefined,null,false,0,''])('falsy row lists retain the empty fallback: %s',async rows=>{
    p.read.mockResolvedValue(rows);expect(await loadPfOrders(7,'owner')).toEqual([]);expect(p.base).not.toHaveBeenCalled();
  });
  it.each([{},'rows',1])('truthy malformed row lists retain a map failure: %s',async rows=>{
    p.read.mockResolvedValue(rows);await expect(loadPfOrders(7,'owner')).rejects.toThrow(TypeError);
  });
  it.each(['read','strict'])('reader %s preserves identifiers, array order and raw conversion',async kind=>{
    const rows=[{order_id:'a',raw:{pfShares:'1'}},{order_id:'b',raw:{pfUserSigned:true}}];p[kind].mockResolvedValue(rows);const load=kind==='read'?loadPfOrders:loadPfOrdersStrict;const player={id:7},owner={user:'owner'},result=await load(player,owner);expect(p[kind]).toHaveBeenCalledWith(player,owner);expect(result.map(row=>row.OrderID)).toEqual(['a','b']);expect(result[1].pfUserSigned).toBe(true);
  });
  it.each(['read','strict'])('reader %s propagates original failure identity',async kind=>{
    const failure=Error('synthetic RDS');p[kind].mockRejectedValue(failure);await expect((kind==='read'?loadPfOrders:loadPfOrdersStrict)(7,'owner')).rejects.toBe(failure);expect(p.base).not.toHaveBeenCalled();
  });
  it('base mapper failure precedes raw-field access and preserves identity',async()=>{
    const failure=Error('base mapper'),raw=vi.fn(()=>{throw Error('raw read');});p.base.mockImplementation(()=>{throw failure;});p.read.mockResolvedValue([{get raw(){return raw();}}]);await expect(loadPfOrders(7,'owner')).rejects.toBe(failure);expect(raw).not.toHaveBeenCalled();
  });
  it('raw field getter failures retain identity',async()=>{
    const failure=Error('raw getter');await expect(mapped({get pfShares(){throw failure;}})).rejects.toBe(failure);
  });
});
