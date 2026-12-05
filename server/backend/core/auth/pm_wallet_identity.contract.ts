import type { IncomingMessage, ServerResponse } from "node:http";
import type * as boundary from "./pm_wallet_identity.js";
import * as implementation from "./pm_wallet_identity_route.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const native: (req: IncomingMessage, res: ServerResponse) => Promise<boolean> = implementation.tryPmWalletIdentity;
const publicIdentity: boundary.PublicWalletIdentity = { userId: "owner", loginEpoch: "epoch", accounts: [{ accountId: 7, walletAddress: "" }] };
const source: boundary.WalletIdentityAccountSource = { provider: "PM", accountId: "7", token: "{}" };
void [entry, reverse, native, publicIdentity, source];
// @ts-expect-error The route remains asynchronous.
const synchronous: (req: IncomingMessage, res: ServerResponse) => boolean = implementation.tryPmWalletIdentity;
// @ts-expect-error Public account IDs are converted to numbers by the existing route.
const rawAccountId: boundary.PublicWalletIdentityAccount = { accountId: "7", walletAddress: "" };
// @ts-expect-error Private wallet material is absent from the public binding shape.
const privateMaterial: boundary.PublicWalletIdentityAccount = { accountId: 7, walletAddress: "", privateKey: "forbidden-field" };
// @ts-expect-error Login epoch at the public boundary is a string.
const invalidEpoch: boundary.PublicWalletIdentity = { userId: "owner", loginEpoch: 7, accounts: [] };
void [synchronous, rawAccountId, privateMaterial, invalidEpoch];
