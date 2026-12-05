import type * as entry from './pf_order_labels.js';
import * as native from './pf_order_label_resolution.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const result: entry.PfOrderLabels = native.resolvePfOrderLabels({marketId: raw, tokenId: raw, fromClient: raw});
const indexed: entry.PfOrderLabels | null = native.labelsFromPredictFunMarketIndex({marketId: raw});
const bare: boolean = native.isBarePfItemLabel(raw, raw);
const hint: string = native.extractPfMarketIdHint(raw, raw);
const sell: string = native.pfSellItemLabel(raw);
// @ts-expect-error Display fields are strings after resolution.
const numeric: number = result.match;
// @ts-expect-error Index lookup can return null.
const certain: entry.PfOrderLabels = native.labelsFromPredictFunMarketIndex();
// @ts-expect-error Explicit null options retain the destructuring failure boundary.
native.resolvePfOrderLabels(null);
// @ts-expect-error Lookup is synchronous.
const asynchronous: Promise<entry.PfOrderLabels> = native.resolvePfOrderLabels();
void [boundary, reverse, result, indexed, bare, hint, sell, numeric, certain, asynchronous];
