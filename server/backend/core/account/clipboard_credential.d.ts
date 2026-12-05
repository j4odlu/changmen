export type { ClipboardCredentialInput, ParsedClipboardCredential } from "./clipboard_credential_codec.ts";
import type { ClipboardCredentialInput, ParsedClipboardCredential } from "./clipboard_credential_codec.ts";

export declare function parseClipboardCredential(text: unknown): ParsedClipboardCredential;
export declare function encodeClipboardCredential(credential: ClipboardCredentialInput): string;
