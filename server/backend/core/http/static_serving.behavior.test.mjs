import path from "node:path";
import { Readable, Writable } from "node:stream";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ stat: vi.fn(), stream: vi.fn() }));
vi.mock("node:fs", () => ({ default: { stat: h.stat, createReadStream: h.stream } }));
import { createStaticHandler, isFastStaticRequest } from "../../static_files.js";
import { PUBLIC_ROOT, ESPORT2_ASSETS_DIR, ESPORT2_EXTENSIONS_DIR, ESPORT2_VERSION_FILE, esport2UrlToFileRel } from "../../public/paths.js";
const roots = Object.fromEntries(["web", "matcher", "public"].map(key => [key + "Dir", path.resolve("virtual-static-serving", key)]));
const files = new Map();
const put = (root, file, bytes = file, directory = false) => { const fp = path.normalize(path.join(root, file)); files.set(fp, { bytes: Buffer.from(bytes), directory }); return fp; };
function response() {
  const chunks = [], res = new Writable({ write(chunk, encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
  res.headersSent = false; res.writeHead = vi.fn(() => { res.headersSent = true; });
  return { res, chunks };
}
async function serve(url = "/", method = "GET", headers = {}, handler = createStaticHandler(roots)) {
  const { res, chunks } = response(), req = { url, method, headers };
  await new Promise((resolve, reject) => { res.once("finish", resolve); res.once("error", reject); try { handler(req, res); } catch (error) { reject(error); } });
  const [status, outHeaders = {}] = res.writeHead.mock.calls.at(-1); return { status, headers: outHeaders, body: Buffer.concat(chunks), req, res };
}
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test"); files.clear();
  h.stat.mockReset().mockImplementation((fp, callback) => { const file = files.get(fp); callback(file ? null : Object.assign(new Error("missing"), { code: "ENOENT" }), file ? { size: file.bytes.length, isDirectory: () => file.directory } : undefined); });
  h.stream.mockReset().mockImplementation(fp => Readable.from([files.get(fp).bytes]));
  put(roots.webDir, "index.html", "web-index"); put(roots.matcherDir, "index.html", "matcher-index");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("static serving compatibility", () => {
  it("retains GET/HEAD fast-path routes", () => { for (const method of ["GET", "HEAD"]) for (const url of ["/assets/file.js", "/favicon.ico", "/esport2/version.json"]) expect(isFastStaticRequest(url, method)).toBe(true); });
  it("retains fast-path case and method restrictions", () => { for (const method of [undefined, "POST", "get", "OPTIONS"]) expect(isFastStaticRequest("/assets/file.js", method)).toBe(false); for (const url of ["/", "/matcher/", "/Assets/file.js", "/assets", "/esport2"]) expect(isFastStaticRequest(url, "GET")).toBe(false); });
  it("checks the method before accessing a malformed path", () => { expect(isFastStaticRequest(null, "POST")).toBe(false); expect(() => isFastStaticRequest(null, "GET")).toThrow(TypeError); });
  it("retains public URL mapping including the fallback suffix", () => { for (const [url, file] of [["/esport2/version.json", "version.json"], ["/esport2/assets/a.css", "assets/a.css"], ["/esport2/extensions/v.zip", "extensions/v.zip"], ["/esport2/", "index.html"], ["/esport2/other", "other"]]) expect(esport2UrlToFileRel(url)).toBe(file); });
  it("keeps public path constants rooted in the same public directory", () => { const root = fileURLToPath(new URL("../../public/", import.meta.url)); expect(PUBLIC_ROOT).toBe(path.dirname(path.join(root, "paths.js"))); expect(ESPORT2_ASSETS_DIR).toBe(path.join(PUBLIC_ROOT, "assets")); expect(ESPORT2_EXTENSIONS_DIR).toBe(path.join(PUBLIC_ROOT, "extensions")); expect(ESPORT2_VERSION_FILE).toBe(path.join(PUBLIC_ROOT, "version.json")); });
  it("serves the web index for an empty or root request URL", async () => { for (const url of [undefined, "", "/"]) { const out = await serve(url); expect(out.status).toBe(200); expect(out.body.toString()).toBe("web-index"); expect(out.headers["Cache-Control"]).toBe("no-cache, no-store, must-revalidate"); } });
  it("retains trailing-slash index resolution", async () => { put(roots.webDir, "section/index.html", "section-index"); expect((await serve("/section/")).body.toString()).toBe("section-index"); });
  it("keeps extensionless SPA fallback to the root web index", async () => { const out = await serve("/missing/route?x=1"); expect(out.status).toBe(200); expect(out.body.toString()).toBe("web-index"); });
  it("returns 404 for missing files with an extension", async () => { const out = await serve("/missing.js"); expect(out.status).toBe(404); expect(out.body.toString()).toBe("Not found"); });
  it("returns 404 when the SPA fallback index is missing", async () => { files.delete(path.join(roots.webDir, "index.html")); const out = await serve("/missing"); expect(out.status).toBe(404); expect(out.body.toString()).toBe("Not found"); });
  it("uses the root SPA index for a directory instead of a nested index", async () => { put(roots.webDir, "directory", "", true); put(roots.webDir, "directory/index.html", "nested"); expect((await serve("/directory")).body.toString()).toBe("web-index"); });
  it("serves matcher HTML from its own root without caching", async () => { const out = await serve("/matcher/"); expect(out.body.toString()).toBe("matcher-index"); expect(out.headers["Cache-Control"]).toBe("no-cache, no-store, must-revalidate"); });
  it("serves matcher venue and game assets from the web root", async () => { for (const file of ["assets/venue/ob.png", "assets/games/cs2.svg"]) { put(roots.webDir, file, "shared-icon"); const out = await serve("/matcher/" + file); expect(out.body.toString()).toBe("shared-icon"); expect(out.headers["Cache-Control"]).toBe("no-cache, no-store, must-revalidate"); } });
  it("does not apply SPA fallback below matcher", async () => { expect((await serve("/matcher/missing")).status).toBe(404); });
  it("canonicalizes only the matcher prefix while retaining its query", async () => { for (const [url, location] of [["/matcher?x=1", "/matcher/?x=1"], ["/MATCHER/?x=1", "/matcher/?x=1"], ["/MATCHER/Assets/a.js?x=1", "/matcher/Assets/a.js?x=1"]]) { const out = await serve(url); expect(out.status).toBe(301); expect(out.headers.Location).toBe(location); } });
  it("retains the /matcher redirect even without a matcher root", async () => { const out = await serve("/matcher?x=1", "GET", {}, createStaticHandler({ ...roots, matcherDir: undefined })); expect(out.headers.Location).toBe("/matcher/?x=1"); });
  it("retains app, login and console redirects", async () => { for (const [url, location] of [["/app?x=1", "/"], ["/app/", "/"], ["/login?x=1", "/?x=1"], ["/login/?x=1", "/?x=1"], ["/console?x=1", "/"], ["/console/other", "/"]]) { const out = await serve(url); expect(out.status).toBe(301); expect(out.headers.Location).toBe(location); } });
  it("retains app and extension redirect suffixes without adding query preservation", async () => { expect((await serve("/app/settings?x=1")).headers.Location).toBe("/settings"); expect((await serve("/console/extensions/v.zip?x=1")).headers.Location).toBe("/esport2/extensions/v.zip"); });
  it("maps version files and extension packages into the public root", async () => { for (const [url, file, type] of [["/esport2/version.json", "version.json", "application/json; charset=utf-8"], ["/esport2/extensions/v.zip", "extensions/v.zip", "application/zip"]]) { put(roots.publicDir, file, "public-data"); const out = await serve(url); expect(out.body.toString()).toBe("public-data"); expect(out.headers["Content-Type"]).toBe(type); } });
  it("retains directory redirects outside the SPA root", async () => { put(roots.publicDir, "assets/folder", "", true); const out = await serve("/esport2/assets/folder?x=1"); expect(out.headers.Location).toBe("/esport2/assets/folder/?x=1"); });
  it("retains the original normalized path containment check", async () => { const out = await serve("/../../outside.txt"); expect(out.status).toBe(403); expect(out.body.toString()).toBe("Forbidden"); expect(h.stream).not.toHaveBeenCalled(); });
  it("keeps extension-based content types and their original case sensitivity", async () => { for (const [file, type] of [["a.css", "text/css; charset=utf-8"], ["a.js", "text/javascript; charset=utf-8"], ["a.woff2", "font/woff2"], ["a.woff", "font/woff"], ["a.svg", "image/svg+xml"], ["a.png", "image/png"], ["a.jpg", "image/jpeg"], ["a.jpeg", "image/jpeg"], ["a.webp", "image/webp"], ["a.gif", "image/gif"], ["a.JS", "application/octet-stream"]]) { put(roots.webDir, file, "asset"); expect((await serve("/" + file)).headers["Content-Type"]).toBe(type); } });
  it("retains immutable cache semantics for any assets path with an extension", async () => { put(roots.webDir, "assets/plain.js", "asset"); expect((await serve("/assets/plain.js")).headers["Cache-Control"]).toBe("public, max-age=31536000, immutable"); });
  it("keeps the shorter asset cache for extensionless assets", async () => { put(roots.webDir, "assets/noext", "asset"); expect((await serve("/assets/noext")).headers["Cache-Control"]).toBe("no-cache, no-store, must-revalidate"); });
  it("captures the public asset cache mode when the handler is created", async () => { put(roots.publicDir, "assets/font.woff", "font"); const dev = createStaticHandler(roots); vi.stubEnv("NODE_ENV", "production"); const prod = createStaticHandler(roots); expect((await serve("/esport2/assets/font.woff", "GET", {}, dev)).headers["Cache-Control"]).toBe("no-cache, must-revalidate"); expect((await serve("/esport2/assets/font.woff", "GET", {}, prod)).headers["Cache-Control"]).toBe("public, max-age=31536000, immutable"); });
  it("echoes the original origin and retains Vary Origin for plain responses", async () => { const out = await serve("/", "GET", { origin: "https://origin.invalid" }); expect(out.headers["Access-Control-Allow-Origin"]).toBe("https://origin.invalid"); expect(out.headers.Vary).toBe("Origin"); });
  it("gzip-compresses supported GET content and retains the original Vary replacement", async () => { const out = await serve("/", "GET", { "accept-encoding": "GZip;q=0", origin: "https://origin.invalid" }); expect(out.headers["Content-Encoding"]).toBe("gzip"); expect(out.headers.Vary).toBe("Accept-Encoding"); expect(zlib.gunzipSync(out.body).toString()).toBe("web-index"); });
  it("leaves binary assets uncompressed even when gzip is accepted", async () => { put(roots.webDir, "a.png", Buffer.from([0, 255, 65])); const out = await serve("/a.png", "GET", { "accept-encoding": "gzip" }); expect(out.headers["Content-Encoding"]).toBeUndefined(); expect(out.body).toEqual(Buffer.from([0, 255, 65])); });
  it("returns raw file length with no body or gzip for HEAD", async () => { const out = await serve("/", "HEAD", { "accept-encoding": "gzip", origin: "https://origin.invalid" }); expect(out.headers["Content-Length"]).toBe("9"); expect(out.headers["Content-Encoding"]).toBeUndefined(); expect(out.headers.Vary).toBe("Origin"); expect(out.body.length).toBe(0); expect(h.stream).not.toHaveBeenCalled(); });
  it("returns the original HEAD 404 if the file disappears before its second stat", async () => { let calls = 0; h.stat.mockImplementation((fp, callback) => { if (++calls === 2) callback(new Error("gone")); else callback(null, { size: 9, isDirectory: () => false }); }); const out = await serve("/", "HEAD"); expect(out.status).toBe(404); expect(out.body.length).toBe(0); });
  it("ends a plain response after a read-stream error without rewriting sent headers", async () => { h.stream.mockImplementation(() => { const stream = new Readable({ read() {} }); queueMicrotask(() => stream.destroy(new Error("read failed"))); return stream; }); const out = await serve("/"); expect(out.res.writeHead.mock.calls).toHaveLength(1); expect(out.status).toBe(200); expect(out.body.length).toBe(0); });
  it("retains plain-body forwarding for methods other than GET and HEAD", async () => { const out = await serve("/", "POST", { "accept-encoding": "gzip" }); expect(out.body.toString()).toBe("web-index"); expect(out.headers["Content-Encoding"]).toBeUndefined(); });
});
