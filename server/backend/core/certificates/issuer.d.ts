export interface PublicAuthorityCertificate { subject: string; fingerprint: string; notBefore: number; expiresAt: number; pem: string }
export interface CertificateAuthorityStatus { ready: boolean; root: PublicAuthorityCertificate | null; issuer: PublicAuthorityCertificate | null }
export interface ClientCertificateMetadata {
  userId: unknown; label: string; fingerprint: string; serial: string; cn: string; pem: string; notBefore: number; expiresAt: number;
}
export interface IssuedClientCertificate extends ClientCertificateMetadata { p12: string }
export function issuerReady(): boolean;
export function certificateMetadata(pem: unknown, userId: unknown, label?: unknown): ClientCertificateMetadata;
export function verifyManagedCertificate(pem: string): Promise<void>;
export function issueManagedCertificate(input: RawCertificateIssueInput): Promise<IssuedClientCertificate>;
export function certificateAuthorityStatus(): Promise<CertificateAuthorityStatus>;
export interface RawCertificateIssueInput { userId?: unknown; password?: unknown; days?: unknown; label?: unknown }
