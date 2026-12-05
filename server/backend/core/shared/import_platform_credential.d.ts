export type { ImportedPlatformCredential, PlatformCredentialImportResult } from "./platform_credential_import.ts";
import type { PlatformCredentialImportResult } from "./platform_credential_import.ts";

export declare const PLATFORMS_FILE: string;
export declare function readPlatformsFile(): unknown;
export declare function writePlatformsFile(data: unknown): void;
export declare function importPlatformCredential(base64Text: unknown): PlatformCredentialImportResult;
