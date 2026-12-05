import type { IncomingMessage, ServerResponse } from "node:http";
import type { CertificateAdminStore } from "@changmen/db";
import type * as entry from "./routes.js";
import * as native from "./certificate_admin_routes.ts";
import { certificateMetadata, issueManagedCertificate, certificateAuthorityStatus } from "./issuer.js";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const req: IncomingMessage;
declare const res: ServerResponse;
declare const store: CertificateAdminStore;
const handled: Promise<boolean> = native.tryCertificateRoutes(req, res);
const injected: Promise<boolean> = native.tryCertificateRoutes(req, res, { db: store, requireHttpUser: async () => ({ user: { id: "owner", userName: "synthetic", role: "admin" }, identity: undefined }) });
const metadata = certificateMetadata("synthetic-public-pem", "owner", null);
const rawOwner: unknown = metadata.userId;
const pem: string = metadata.pem;
const issued: Promise<import("./issuer.js").IssuedClientCertificate> = issueManagedCertificate({ userId: "owner", password: "synthetic-password" });
const authority: Promise<import("./issuer.js").CertificateAuthorityStatus> = certificateAuthorityStatus();
// @ts-expect-error Certificate routes return an asynchronous handled flag.
const synchronous: boolean = native.tryCertificateRoutes(req, res);
// @ts-expect-error The HTTP response is required.
native.tryCertificateRoutes(req);
// @ts-expect-error An injected registry must implement the required operations.
native.tryCertificateRoutes(req, res, { db: {} });
void [boundary, reverse, handled, injected, rawOwner, pem, issued, authority, synchronous];
