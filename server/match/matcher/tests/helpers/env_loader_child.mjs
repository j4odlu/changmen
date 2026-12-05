import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

const input = JSON.parse(fs.readFileSync(0, "utf8"));
const require = createRequire(import.meta.url);
const dotenv = require(input.dotenvEntry);
const original = Object.fromEntries(["readFileSync", "existsSync"].map(key => [key, fs[key].bind(fs)]));
const realConfig = dotenv.config;
const originalConsole = { ...console };
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "changmen-env-fixture-"));
let root, candidates, calls, spec, configCount, networkAttempts = 0, databaseImportAttempts = 0, realEnvAttempts = 0;
const blocked = () => { networkAttempts++; throw Error("Network forbidden in environment fixture"); };
globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
registerHooks({ resolve(name, context, next) {
  if (name === "dotenv") return { url: pathToFileURL(input.dotenvEntry).href, shortCircuit: true };
  if (name === "@changmen/db" || name.startsWith("@changmen/db/")) { databaseImportAttempts++; throw Error("DB forbidden in environment fixture"); }
  return next(name, context);
} });
Date.now = () => 1800000000000; Math.random = () => 0.25;
function normalize(value) {
  if (typeof value === "string") return value.split(root).join("<fixture-root>");
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]));
  return value;
}
function errorView(error) {
  if (!error) return undefined;
  return normalize(Object.fromEntries(["name", "message", "code", "errno", "syscall", "path"].filter(key => error[key] !== undefined).map(key => [key, error[key]])));
}
function keyFor(file) {
  const absolute = path.resolve(String(file));
  if (!Object.values(candidates).includes(absolute)) { realEnvAttempts++; throw Error("Environment access outside fixture"); }
  return Object.keys(candidates).find(key => candidates[key] === absolute);
}
for (const method of Object.keys(original)) fs[method] = (...args) => {
  const file = String(args[0]);
  if (path.basename(file) === ".env") {
    const key = keyFor(file); calls.push([method, key]);
    if (spec.fail?.method === method && spec.fail.key === key) throw Object.assign(Error("synthetic " + method + " failure"), { code: "EACCES" });
  }
  return original[method](...args);
};
dotenv.config = function (options) {
  const key = keyFor(options.path); configCount++; calls.push(["config", key, normalize(options)]);
  if (spec.throwConfigAt === configCount) throw Error("synthetic config throw");
  const result = realConfig.call(this, options);
  calls.push(["configResult", key, normalize(result.parsed), errorView(result.error)]);
  return result;
};
for (const method of ["log", "warn", "error", "info", "debug"]) console[method] = (...args) => calls.push(["console", method, normalize(args)]);
const baseline = { ...process.env }, observations = [];
try {
  for (let index = 0; index < input.cases.length; index++) {
    spec = input.cases[index]; root = path.join(fixtureRoot, String(index));
    const lib = path.join(root, "server/match/matcher/lib"); fs.mkdirSync(lib, { recursive: true });
    candidates = { matcher: path.join(root, "server/match/matcher/.env"), backend: path.join(root, "server/backend/.env"), root: path.join(root, ".env") };
    for (const [key, value] of Object.entries(spec.files ?? {})) {
      assert(Object.hasOwn(candidates, key)); if (value === null) continue;
      fs.mkdirSync(path.dirname(candidates[key]), { recursive: true });
      if (value === "<directory>") fs.mkdirSync(candidates[key]); else fs.writeFileSync(candidates[key], value);
    }
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, baseline, spec.initial);
    calls = []; configCount = 0;
    const exports = {}, stages = [];
    for (const name of spec.modules ?? ["env"]) {
      const source = input.sources[name], file = path.join(lib, name + source.extension);
      if (!original.existsSync(file)) fs.writeFileSync(file, source.text);
      let error;
      try {
        const module = await import(pathToFileURL(file).href);
        exports[name] = normalize({ names: Object.keys(module), ...module });
        if (spec.checkCjs) {
          const cjs = require(file);
          assert.deepEqual(Object.keys(cjs), Object.keys(module));
          for (const key of Object.keys(module)) assert.equal(cjs[key], module[key]);
        }
      } catch (failure) { error = errorView(failure); }
      stages.push({ name, error, env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !Object.hasOwn(baseline, key)).sort()) });
    }
    observations.push({ label: spec.label, calls, exports, stages });
  }
} finally {
  Object.assign(fs, original); dotenv.config = realConfig; Object.assign(console, originalConsole);
  const absolute = path.resolve(fixtureRoot);
  assert.equal(path.dirname(absolute), path.resolve(os.tmpdir()));
  assert.match(path.basename(absolute), /^changmen-env-fixture-/);
  function rejectLinks(directory) { for (const entry of fs.readdirSync(directory)) { const file = path.join(directory, entry), stat = fs.lstatSync(file); assert(!stat.isSymbolicLink(), "Fixture cleanup cannot follow a link"); if (stat.isDirectory()) rejectLinks(file); } }
  rejectLinks(absolute); fs.rmSync(absolute, { recursive: true, force: true });
}
assert.equal(networkAttempts, 0); assert.equal(databaseImportAttempts, 0); assert.equal(realEnvAttempts, 0);
process.stdout.write(JSON.stringify({ observations, networkAttempts, databaseImportAttempts, realEnvAttempts, cleanupVerified: !fs.existsSync(fixtureRoot) }));
