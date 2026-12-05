// Existing certificate registry ports. No SQL or runtime implementation is added.
declare module "@changmen/db" {
  export interface CertificateAdminList extends Record<string, unknown> { users: readonly { id?: unknown }[] }
  export interface CertificateAdminStore {
    certificateRegistryEnabled(): boolean;
    listClientCertificates(): Promise<CertificateAdminList>;
    getClientCertificateDetail(fingerprint: unknown): Promise<unknown>;
    getClientCertificate(fingerprint: unknown): Promise<({ user_id?: unknown } & Record<string, unknown>) | null>;
    registerClientCertificate(data: object, actorId: unknown, operation?: unknown): Promise<unknown>;
    updateClientCertificateLabel(fingerprint: unknown, label: unknown, actorId: unknown): Promise<unknown>;
    revokeClientCertificates(fingerprints: readonly unknown[], actorId: unknown, reason: unknown): Promise<unknown>;
  }
  export function certificateRegistryEnabled(): boolean;
  export function listClientCertificates(): Promise<CertificateAdminList>;
  export function getClientCertificateDetail(fingerprint: unknown): Promise<unknown>;
  export function getClientCertificate(fingerprint: unknown): Promise<({ user_id?: unknown } & Record<string, unknown>) | null>;
  export function registerClientCertificate(data: object, actorId: unknown, operation?: unknown): Promise<unknown>;
  export function updateClientCertificateLabel(fingerprint: unknown, label: unknown, actorId: unknown): Promise<unknown>;
  export function revokeClientCertificates(fingerprints: readonly unknown[], actorId: unknown, reason: unknown): Promise<unknown>;
}
