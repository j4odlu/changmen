import { buildPolymarketAddressUserIndex, buildPolymarketTradeUserIndex, resolveTradeUserName } from "./builder_trade_user_index.ts";
import type { BuilderIndexPlayerRow, BuilderIndexProfile, BuilderTradeUserIndex } from "./builder_trade_user_index.ts";

const profiles: readonly BuilderIndexProfile[] = [{ user_name: 47, accounts: null }];
const players: readonly BuilderIndexPlayerRow[] = [{ user_name: "user", account_data: "raw wire value", venue_member_id: 47 }];
const addresses: Map<string, string> = buildPolymarketAddressUserIndex(profiles);
const index: BuilderTradeUserIndex = buildPolymarketTradeUserIndex({ profiles, playerRows: players });
const user: string | undefined = resolveTradeUserName({ owner: 47, maker: null }, index);
const absent: string | undefined = resolveTradeUserName(null, index);
const legacyRows: readonly Record<string, unknown>[] = [{ user_name: "legacy", accounts: [] }];
buildPolymarketAddressUserIndex(legacyRows);
buildPolymarketTradeUserIndex({ playerRows: legacyRows, profiles: legacyRows });
// @ts-expect-error user names in the index remain strings
index.byOwner.set("owner", 47);
// @ts-expect-error index construction is synchronous
const pending: Promise<BuilderTradeUserIndex> = buildPolymarketTradeUserIndex();
// @ts-expect-error absent map entries can remain undefined
const alwaysUser: string = resolveTradeUserName({}, index);
// @ts-expect-error no new null request default
buildPolymarketTradeUserIndex(null);
// @ts-expect-error null profile rows are not silently filtered
buildPolymarketAddressUserIndex([null]);
// @ts-expect-error trade lookup needs an index
resolveTradeUserName({});
void [addresses, index, user, absent, pending, alwaysUser];
