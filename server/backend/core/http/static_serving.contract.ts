import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "../../static_files.js";
import * as native from "../../static_file_handler.ts";
import type * as pathsEntry from "../../public/paths.js";
import * as pathsNative from "../../public/public_path_mapping.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const pathsBoundary: typeof pathsEntry = pathsNative;
const pathsReverse: typeof pathsNative = pathsBoundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const handler = native.createStaticHandler({ publicDir: "/public", webDir: "/web", matcherDir: "/matcher" });
const handled: void = handler(request, response);
const fast: boolean = native.isFastStaticRequest("/assets/file.js", request.method);
const file: string = pathsNative.esport2UrlToFileRel("/esport2/version.json");
const root: string = pathsNative.PUBLIC_ROOT;
// @ts-expect-error Static handlers need explicit public and web roots.
native.createStaticHandler({ publicDir: "/public" });
// @ts-expect-error Static streaming responses use the Node HTTP response interface.
handler(request, {});
// @ts-expect-error Static handling completes through the response stream, not a payload Promise.
const payload: Promise<Buffer> = handler(request, response);
// @ts-expect-error Fast-path checks accept an explicit URL path string.
native.isFastStaticRequest(null, "GET");
// @ts-expect-error Public URL mapping retains a string path input.
pathsNative.esport2UrlToFileRel({ path: "/esport2/version.json" });
void [boundary, reverse, pathsBoundary, pathsReverse, handled, fast, file, root, payload];
