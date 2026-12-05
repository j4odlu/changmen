import type * as player from './pf_player_account.js';
import type * as binding from './pf_account_bind.js';
import {loadPfOrders, loadPfOrdersStrict} from './pf_player_order_reads.ts';
import {loadPfPlayerPredictAccount} from './pf_predict_account_reader.ts';
const lenient: typeof player.loadPfOrders = loadPfOrders;
const strict: typeof player.loadPfOrdersStrict = loadPfOrdersStrict;
const address: typeof binding.loadPfPlayerPredictAccount = loadPfPlayerPredictAccount;
const orderList: Promise<player.PfPlayerOrderRow[]> = loadPfOrdersStrict('7', {owner: 'raw'});
const account: Promise<string> = loadPfPlayerPredictAccount(7n);
// @ts-expect-error Strict order reading remains asynchronous.
const immediate: player.PfPlayerOrderRow[] = loadPfOrdersStrict();
// @ts-expect-error Predict Account loading remains asynchronous.
const immediateAddress: string = loadPfPlayerPredictAccount();
// @ts-expect-error Unknown stored fields must be narrowed before use.
const orderId: string = (null as unknown as player.PfPlayerOrderRow).OrderID;
void [lenient, strict, address, orderList, account, immediate, immediateAddress, orderId];
