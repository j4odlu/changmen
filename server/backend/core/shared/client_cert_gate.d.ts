import type { IncomingHttpHeaders } from "node:http";

/** Request fields read from the native HTTP request; no authentication state is added. */
export interface ClientCertificateRequest {
  headers: IncomingHttpHeaders;
  socket?: { remoteAddress?: string } | null;
}

export interface ClientCertStatus {
  hasClientCert: boolean;
  subject: string;
  fingerprint?: string;
}

export interface ClientCertificateAudit {
  certCn: string;
  certFingerprint: string;
}

export interface CertLoginCertificate {
  hasClientCert?: boolean;
  subject?: unknown;
}

export function readClientCertStatus(req?: ClientCertificateRequest | null): ClientCertStatus;
export function clientCertificateAudit(req?: ClientCertificateRequest | null): ClientCertificateAudit;
export function clientCertCnFromSubject(subject: unknown): string;
export function isCertLoginBindEnabled(): boolean;
export function certLoginBindError(userName: unknown, cert: CertLoginCertificate | null | undefined): string | null;
