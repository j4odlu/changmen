import * as native from './certificate_issuer.ts';
import type * as entry from './issuer.js';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: Record<string, unknown>;
const issued: Promise<entry.IssuedClientCertificate> = native.issueManagedCertificate(raw);
const metadata: entry.ClientCertificateMetadata = native.certificateMetadata(null, raw, false);
const ready: boolean = native.issuerReady();
const verified: Promise<void> = native.verifyManagedCertificate('synthetic-public');
const status: Promise<entry.CertificateAuthorityStatus> = native.certificateAuthorityStatus();
const rawOwner: unknown = metadata.userId;
// @ts-expect-error Inputs are raw request objects; the issuer validates their fields at runtime.
native.issueManagedCertificate(null);
// @ts-expect-error Verification requires a PEM string.
native.verifyManagedCertificate({});
// @ts-expect-error Issuance remains asynchronous.
const synchronous: entry.IssuedClientCertificate = native.issueManagedCertificate(raw);
void [boundary, reverse, issued, metadata, ready, verified, status, rawOwner, synchronous];
