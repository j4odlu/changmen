import type * as boundary from "./pm_token_strip.js";
import * as implementation from "./account_token_projection.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const token: (input: unknown) => string | undefined = implementation.toPolymarketPersistToken;
const scan: (input: unknown) => boolean = implementation.polymarketTokenHasPrivateKeyMaterial;
const row = { provider: "PM", token: "{}", retained: 7 };
const sameRow: typeof row = implementation.projectPolymarketAccountRow(row);
const rows: readonly (typeof row)[] = [row];
const sameList: typeof rows = implementation.projectPolymarketAccountTokens(rows);
const passthrough: null = implementation.projectPolymarketAccountTokens(null);
const credentials: boundary.PersistedApiCredentials = { apiKey: "fixture", secret: "fixture", passphrase: "fixture" };
const dto: boundary.PolymarketPersistedToken = { apiCreds: credentials, signatureType: "3" };
void [entry, reverse, token, scan, sameRow, sameList, passthrough, dto];
// @ts-expect-error A rejected save must include its message.
const missingMessage: boundary.PersistDtoResult = { ok: false };
// @ts-expect-error Persisted API credentials must include all three fields.
const partialCredentials: boundary.PersistedApiCredentials = { apiKey: "fixture" };
// @ts-expect-error Null input may project to undefined at the token boundary.
const guaranteedString: (input: unknown) => string = implementation.toPolymarketPersistToken;
// @ts-expect-error Runtime return envelopes preserve boolean discriminants.
const invalidResult: boundary.PersistDtoResult = { ok: "true" };
void [missingMessage, partialCredentials, guaranteedString, invalidResult];
