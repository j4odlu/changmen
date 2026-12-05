import type * as codecEntry from "../account/clipboard_credential.js";
import * as codec from "../account/clipboard_credential_codec.ts";
import type * as importEntry from "./import_platform_credential.js";
import * as importer from "./platform_credential_import.ts";

const codecBoundary: typeof codecEntry = codec;
const codecReverse: typeof codec = codecBoundary;
const importBoundary: typeof importEntry = importer;
const importReverse: typeof importer = importBoundary;
const parse: (text: unknown) => codecEntry.ParsedClipboardCredential = codec.parseClipboardCredential;
const encode: (value: codecEntry.ClipboardCredentialInput) => string = codec.encodeClipboardCredential;
const runImport: (text: unknown) => importEntry.PlatformCredentialImportResult = importer.importPlatformCredential;
const read: () => unknown = importer.readPlatformsFile;
const write: (value: unknown) => void = importer.writePlatformsFile;
const result = importer.importPlatformCredential("fixture");
const gateway: string = result.entry.gateway;
// @ts-expect-error Parsing preserves raw token values rather than coercing them.
const token: string = codec.parseClipboardCredential("fixture").token;
// @ts-expect-error The raw storage reader does not guarantee a valid map.
const file: Record<string, importEntry.ImportedPlatformCredential> = importer.readPlatformsFile();
// @ts-expect-error Encoding reads an object and does not add a null guard.
codec.encodeClipboardCredential(null);
// @ts-expect-error The import result timestamp is numeric.
const timestamp: string = result.entry.updatedAt;
void [codecBoundary, codecReverse, importBoundary, importReverse, parse, encode, runImport, read, write, gateway, token, file, timestamp];
