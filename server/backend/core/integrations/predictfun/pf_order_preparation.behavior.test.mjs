import {beforeEach, describe, expect, it, vi} from 'vitest';
const p=vi.hoisted(()=>({base:vi.fn(),credentials:vi.fn(),make:vi.fn(),wallet:vi.fn(),approvals:vi.fn(),events:vi.fn(),jwt:vi.fn(),amounts:vi.fn(),book:vi.fn(),market:vi.fn()}));
vi.mock('./house_credentials.js',()=>({resolvePredictFunApiBase:p.base,resolvePredictFunHouseCredentials:p.credentials,resolvePfHouseMaxStakeUsdt(){throw Error('Unexpected submit config');}}));
vi.mock('./pf_auth.js',()=>({fetchPredictFunHouseJwt:p.jwt}));
vi.mock('./pf_api.js',()=>({fetchPredictOrderbook:p.book,fetchPredictMarket:p.market,predictFunPost(){throw Error('Unexpected submit');}}));
vi.mock('./pf_house_approvals.js',()=>({ensureHouseApprovals:p.approvals}));
vi.mock('./pf_wallet_events.js',()=>({ensureHouseWalletEventsStarted:p.events}));
vi.mock('@predictdotfun/sdk',()=>({ChainId:{BnbMainnet:56,BnbTestnet:97},Side:{BUY:'buy',SELL:'sell'},OrderBuilder:{make:p.make}}));
vi.mock('ethers',()=>({Wallet:class{constructor(key){p.wallet(key);}async getAddress(){return 'synthetic-maker';}signMessage(){throw Error('Unexpected signature');}}}));
import * as service from './pf_order_service.js';
const book=Object.freeze({marketId:'m',updateTimestampMs:123,asks:Object.freeze([Object.freeze([0.4,10]),Object.freeze([0.5,20])]),bids:Object.freeze([Object.freeze([0.3,20])])});
const market=Object.freeze({status:'REGISTERED',tradingStatus:'OPEN',feeRateBps:'100',decimalPrecision:2,outcomes:Object.freeze([Object.freeze({onChainId:'yes',indexSet:1}),Object.freeze({onChainId:'no',indexSet:2})])});
beforeEach(()=>{
  for(const port of Object.values(p))port.mockReset();p.base.mockReturnValue('https://main.invalid');p.credentials.mockReturnValue({privateKey:'synthetic'});
  p.amounts.mockReturnValue({makerAmount:5000000000000000000n,takerAmount:10000000000000000000n});p.make.mockResolvedValue({getMarketOrderAmounts:p.amounts});p.jwt.mockResolvedValue('synthetic-jwt');p.book.mockResolvedValue(book);p.market.mockResolvedValue(market);
  service._resetHouseSignerCacheForTests();service._resetExecutableBuyCacheForTests();
});
const quote=amount=>service.estimateHouseMarketBuyMakerUsdt({marketId:'m',tokenId:'yes',apiBetMoney:amount,maxPrice:0.5,yesBook:book,market});
describe('PF order preparation through existing public services',()=>{
  it.each([[1,1000000000000000000n],['1.25',1250000000000000000n],[0.000001,1000000000000n],[0.0000001,0n],[0.0000005,1000000000000n],[1.0000005,1000001000000000000n],[' 2 ',2000000000000000000n],[true,1000000000000000000n],[[2],2000000000000000000n]])('preserves original six-decimal USDT conversion for %s',async(amount,wei)=>{
    const result=await quote(amount);expect(p.amounts.mock.calls[0][0]).toEqual({side:'buy',valueWei:wei,slippageBps:200n,isMinAmountOut:true});expect(result.makerUsdt).toBe(5);expect(result.shares).toBe(10);expect(result.bookPrice).toBe(0.4);
  });
  it.each([undefined,null,false,0,-1,NaN,Infinity,-Infinity,'','bad',[],{}])('keeps invalid amount failures after signer preparation: %s',async amount=>{
    await expect(quote(amount)).rejects.toThrow(/无效买入金额/);expect(p.make).toHaveBeenCalledOnce();expect(p.approvals).toHaveBeenCalledOnce();expect(p.jwt).toHaveBeenCalledOnce();expect(p.amounts).not.toHaveBeenCalled();
  });
  it('preserves a thrown amount conversion without submitting or translating it',async()=>{
    const failure=Error('amount');await expect(quote({valueOf(){throw failure;}})).rejects.toBe(failure);expect(p.amounts).not.toHaveBeenCalled();
  });
  it('preserves Symbol conversion failure',async()=>{await expect(quote(Symbol('amount'))).rejects.toBeInstanceOf(TypeError);expect(p.amounts).not.toHaveBeenCalled();});
  it.each([['https://testnet.invalid',97],['testnet',97],['TESTNET',56],['https://main.invalid',56],['',56],[undefined,56],[null,56],[97,56],[{toString:()=> 'testnet'},97]])('retains case-sensitive chain selection for %s',async(base,chain)=>{
    p.base.mockReturnValue(base);await quote(1);expect(p.make.mock.calls[0][0]).toBe(chain);expect(p.wallet).toHaveBeenCalledWith('synthetic');
  });
  it('keeps chain conversion failures before SDK construction',async()=>{
    const failure=Error('chain');p.base.mockReturnValue({toString(){throw failure;}});await expect(quote(1)).rejects.toBe(failure);expect(p.make).not.toHaveBeenCalled();expect(p.approvals).not.toHaveBeenCalled();
  });
  it('retains original preparation order and cached builder reuse',async()=>{
    const trace=[];p.base.mockImplementation(()=>{trace.push('base');return 'main';});p.wallet.mockImplementation(()=>trace.push('wallet'));p.make.mockImplementation(async()=>{trace.push('make');return {getMarketOrderAmounts:p.amounts};});p.approvals.mockImplementation(async()=>trace.push('approvals'));p.events.mockImplementation(()=>trace.push('events'));p.jwt.mockImplementation(async()=>{trace.push('jwt');return 'token';});p.amounts.mockImplementation(()=>{trace.push('amounts');return {makerAmount:1n,takerAmount:2n};});
    await quote(1);expect(trace).toEqual(['base','wallet','make','approvals','events','jwt','amounts']);await quote(2);expect(trace.slice(-2)).toEqual(['jwt','amounts']);expect(p.make).toHaveBeenCalledOnce();
  });
  it('reuses the same market/token/price cache entry while rerunning per-amount FOK depth checks',async()=>{
    const params={marketId:'m',tokenId:'yes',maxPrice:0.5,detectionOdds:2,apiBetMoney:5};const first=await service.resolveExecutableBuy(params);expect(await service.resolveExecutableBuy({...params,apiBetMoney:8})).toBe(first);
    await expect(service.resolveExecutableBuy({...params,apiBetMoney:15})).rejects.toThrow(/FOK 盘口深度不足/);expect(p.book).toHaveBeenCalledOnce();expect(p.market).toHaveBeenCalledOnce();expect(p.make).not.toHaveBeenCalled();
  });
  it('keeps cache-key string coercion for market/token and numeric price',async()=>{
    const first=await service.resolveExecutableBuy({marketId:1,tokenId:'yes',maxPrice:0.5,apiBetMoney:5});const same=await service.resolveExecutableBuy({marketId:'1',tokenId:{toString:()=> 'yes'},maxPrice:0.50,apiBetMoney:5});expect(same).toBe(first);expect(p.book).toHaveBeenCalledOnce();
  });
  it('keeps distinct cache entries for changed market/token/price',async()=>{
    const params={marketId:'m',tokenId:'yes',maxPrice:0.5,apiBetMoney:1};await service.resolveExecutableBuy(params);await service.resolveExecutableBuy({...params,marketId:'m2'});await service.resolveExecutableBuy({...params,tokenId:'no',maxPrice:0.8});await service.resolveExecutableBuy({...params,maxPrice:0.6});expect(p.book).toHaveBeenCalledTimes(4);expect(p.market).toHaveBeenCalledTimes(4);
  });
  it('keeps market/token cache-key coercion order and raw fetch arguments',async()=>{
    const trace=[],marketId={toString(){trace.push('market');return 'm';}},tokenId={toString(){trace.push('token');return 'yes';}};await service.resolveExecutableBuy({marketId,tokenId,maxPrice:0.5,apiBetMoney:1});expect(trace.slice(0,2)).toEqual(['market','token']);expect(p.book).toHaveBeenCalledWith(marketId);expect(p.market).toHaveBeenCalledWith(marketId);
  });
  it('propagates cache-key coercion errors before any fetch',async()=>{
    const failure=Error('key');await expect(service.resolveExecutableBuy({marketId:{toString(){throw failure;}},tokenId:'yes',maxPrice:0.5,apiBetMoney:1})).rejects.toBe(failure);expect(p.book).not.toHaveBeenCalled();expect(p.market).not.toHaveBeenCalled();
  });
});
