import {beforeEach, describe, expect, it, vi} from 'vitest';
const p=vi.hoisted(()=>({credentials:vi.fn(),base:vi.fn(),jwt:vi.fn(),make:vi.fn(),wallet:vi.fn(),address:vi.fn(),contractSign:vi.fn(),eoaSign:vi.fn()}));
vi.mock('./house_credentials.js',()=>({resolvePredictFunHouseCredentials:p.credentials,resolvePredictFunApiBase:p.base}));
vi.mock('./pf_auth.js',()=>({fetchPredictFunHouseJwt:p.jwt}));
vi.mock('@predictdotfun/sdk',()=>({ChainId:{BnbMainnet:56,BnbTestnet:97},OrderBuilder:{make:p.make}}));
vi.mock('ethers',()=>({Wallet:class{constructor(key){p.wallet(key);}getAddress(){return p.address();}signMessage(message){return p.eoaSign(message);}}}));
import * as session from './pf_house_session.js';
const eoa='0x1100000000000000000000000000000000000001',account='0x2200000000000000000000000000000000000002';
beforeEach(()=>{
  for(const port of Object.values(p))port.mockReset();
  p.credentials.mockReturnValue({privateKey:'synthetic',predictAccount:account});
  p.base.mockReturnValue('https://synthetic.invalid');p.address.mockResolvedValue(eoa);
  p.make.mockResolvedValue({signPredictAccountMessage:p.contractSign});p.contractSign.mockResolvedValue('contract-signature');p.eoaSign.mockResolvedValue('eoa-signature');
  p.jwt.mockImplementation(async({signMessage})=>{await signMessage('message');return 'jwt';});
  session._resetHouseSessionBuilderCacheForTests();
});
describe('PF official JWT session characterization',()=>{
  it.each([undefined,null,{}, {privateKey:''}, {privateKey:null}, {privateKey:0}])('rejects missing credentials before SDK construction: %s',async credentials=>{
    p.credentials.mockReturnValue(credentials);await expect(session.fetchPredictFunHouseOrderJwt()).rejects.toThrow('未配置 Predict.fun 运营主号（PREDICT_FUN_PRIVY_PRIVATE_KEY）');expect(p.wallet).not.toHaveBeenCalled();expect(p.jwt).not.toHaveBeenCalled();
  });
  it.each([undefined,null,'','  ',false,0,account,` ${account} `])('preserves predict-account coercion and signer selection: %s',async predictAccount=>{
    p.credentials.mockReturnValue({privateKey:'synthetic',predictAccount});
    const normalized=String(predictAccount??'').trim(),maker=normalized||eoa;
    expect(await session.fetchPredictFunHouseOrderJwt()).toEqual({jwt:'jwt',maker,apiBase:'https://synthetic.invalid'});
    expect(p.jwt.mock.calls[0][0].signer).toBe(maker);
    expect(p.make.mock.calls[0].length).toBe(normalized?3:2);
    if(normalized){expect(p.make.mock.calls[0][2]).toEqual({predictAccount:normalized});expect(p.contractSign).toHaveBeenCalledWith('message');expect(p.eoaSign).not.toHaveBeenCalled();}
    else{expect(p.eoaSign).toHaveBeenCalledWith('message');expect(p.contractSign).not.toHaveBeenCalled();}
  });
  it.each(['https://main.invalid','https://testnet.invalid','https://TESTNET.invalid','testnet', '',undefined,null,56])('preserves case-sensitive testnet chain selection: %s',async base=>{
    p.base.mockReturnValue(base);const result=await session.fetchPredictFunHouseOrderJwt();expect(result.apiBase).toBe(base);expect(p.make.mock.calls[0][0]).toBe(String(base).includes('testnet')?97:56);
  });
  it('keeps JWT cache hits lazy while constructing only the outer EOA',async()=>{
    p.jwt.mockResolvedValue('cached');expect((await session.fetchPredictFunHouseOrderJwt()).jwt).toBe('cached');expect(p.wallet).toHaveBeenCalledOnce();expect(p.make).not.toHaveBeenCalled();expect(p.contractSign).not.toHaveBeenCalled();
  });
  it('reuses the built signer on subsequent signing requests',async()=>{
    await session.fetchPredictFunHouseOrderJwt();await session.fetchPredictFunHouseOrderJwt();expect(p.make).toHaveBeenCalledOnce();expect(p.wallet).toHaveBeenCalledTimes(3);expect(p.contractSign).toHaveBeenCalledTimes(2);
  });
  it('explicit reset rebuilds the cached signer',async()=>{
    await session.fetchPredictFunHouseOrderJwt();session._resetHouseSessionBuilderCacheForTests();await session.fetchPredictFunHouseOrderJwt();expect(p.make).toHaveBeenCalledTimes(2);
  });
  it('shares a pending builder between concurrent requests',async()=>{
    let resolveBuild;const pending=new Promise(resolve=>{resolveBuild=resolve;});p.make.mockReturnValue(pending);
    const a=session.fetchPredictFunHouseOrderJwt();
    await vi.waitFor(()=>expect(p.make).toHaveBeenCalledOnce());
    const b=session.fetchPredictFunHouseOrderJwt();
    await vi.waitFor(()=>expect(p.jwt).toHaveBeenCalledTimes(2));resolveBuild({signPredictAccountMessage:p.contractSign});
    expect(await Promise.all([a,b])).toHaveLength(2);expect(p.make).toHaveBeenCalledOnce();expect(p.contractSign).toHaveBeenCalledTimes(2);
  });
  it.each([undefined,null,false,0,'missing'])('falls back to EOA for non-callable contract signing method: %s',async method=>{
    p.make.mockResolvedValue({signPredictAccountMessage:method});await session.fetchPredictFunHouseOrderJwt();expect(p.eoaSign).toHaveBeenCalledWith('message');expect(p.contractSign).not.toHaveBeenCalled();
  });
  it.each(['make','contractSign','jwt','address'])('preserves failure identity and retry behavior: %s',async stage=>{
    if(stage==='address')p.credentials.mockReturnValue({privateKey:'synthetic'});
    const failure=Error(stage);p[stage].mockRejectedValueOnce(failure);await expect(session.fetchPredictFunHouseOrderJwt()).rejects.toBe(failure);
    expect((await session.fetchPredictFunHouseOrderJwt()).jwt).toBe('jwt');
    if(stage==='make')expect(p.make).toHaveBeenCalledTimes(2);
    if(stage==='contractSign')expect(p.make).toHaveBeenCalledOnce();
  });
  it.each(['credentials','base','wallet'])('preserves synchronous boundary failures: %s',async stage=>{
    const failure=Error(stage);p[stage].mockImplementationOnce(()=>{throw failure;});await expect(session.fetchPredictFunHouseOrderJwt()).rejects.toBe(failure);expect(p.make).not.toHaveBeenCalled();
  });
  it('keeps an existing builder when credentials change without explicit reset',async()=>{
    await session.fetchPredictFunHouseOrderJwt();p.credentials.mockReturnValue({privateKey:'different',predictAccount:eoa});p.base.mockReturnValue('https://testnet.invalid');
    expect(await session.fetchPredictFunHouseOrderJwt()).toEqual({jwt:'jwt',maker:eoa,apiBase:'https://testnet.invalid'});expect(p.make).toHaveBeenCalledOnce();expect(p.contractSign).toHaveBeenCalledTimes(2);
  });
  it('checks credentials again on a signing miss and retries after restoration',async()=>{
    p.credentials.mockReturnValueOnce({privateKey:'synthetic',predictAccount:account}).mockReturnValueOnce(null);
    await expect(session.fetchPredictFunHouseOrderJwt()).rejects.toThrow('未配置 Predict.fun 运营主号');expect(p.make).not.toHaveBeenCalled();expect((await session.fetchPredictFunHouseOrderJwt()).jwt).toBe('jwt');
  });
});
