import {parseUsdtToWei, resolvePredictChainId, executableBuyCacheKey} from './pf_order_preparation.ts';
const wei: bigint = parseUsdtToWei('1.25');
const chain: 56 | 97 = resolvePredictChainId('https://testnet.invalid');
const key: string = executableBuyCacheKey(1, 'yes', 0.5);
const raw: string = executableBuyCacheKey(undefined, null, Symbol('price'));
// @ts-expect-error Monetary wei must not be represented by a floating-point number.
const unsafeWei: number = parseUsdtToWei(1);
// @ts-expect-error Network choice remains constrained to the existing two chains.
const otherChain: 1 = resolvePredictChainId('main');
// @ts-expect-error Cache keys retain the existing string representation.
const tuple: readonly unknown[] = executableBuyCacheKey('m', 'yes', 0.5);
void [wei, chain, key, raw, unsafeWei, otherChain, tuple];
