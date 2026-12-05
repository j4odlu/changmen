import { beforeAll, expect, it } from "vitest";
import fs from "node:fs";
import { backendInstallProfile } from "../deploy/backend-install-profile.mjs";
import { certifyBackendDynamicPaths, assertDynamicPathParity, dynamicPathEnvironmentKeys } from "./backend-dynamic-paths.mjs";
import { analyzePmLoaderBindings } from "./pm-loader-bindings.mjs";
import { spawnSync } from "node:child_process";

const root = process.cwd(), entries = backendInstallProfile(root).entries;
const policy = JSON.parse(fs.readFileSync(new URL("./backend-dynamic-path-inputs.json", import.meta.url)));
const env = { ...process.env, NODE_OPTIONS: "", NODE_PATH: "" };
let certificate;
beforeAll(() => {
  // This lane has its own clean checkout, independent of the backend build lane.
  const compiled = spawnSync(process.execPath, ["server/backend/scripts/ensure-router-compiled.mjs"],
    { cwd: root, encoding: "utf8", timeout: 90000, windowsHide: true });
  expect(compiled.error, compiled.stderr).toBeUndefined();
  expect(compiled.status, compiled.stdout + compiled.stderr).toBe(0);
  certificate = certifyBackendDynamicPaths(root, entries, env);
}, 120000);

it("certifies all original dynamic sites and the recursively expanded default project inputs", () => {
  expect(certificate.records).toHaveLength(11);
  expect(certificate.expandedRecords).toHaveLength(11);
  expect(certificate.bindings.calls).toHaveLength(14);
  expect(certificate.preloadFiles).toHaveLength(8);
  expect(certificate.uncertified).toEqual([]);
  expect(certificate.graph.unresolved).toEqual([]);
  expect(certificate.defaultProjectClosureCertified).toBe(true);
  expect(certificate.externalDependencyInternalsCertified).toBe(false);
  expect(certificate.productionEnvironmentCertified).toBe(false);
  expect(certificate.expandedRecords.every(row => row.certified && row.proof)).toBe(true);
  expect(certificate.graph.files).toContain("server/venues/registry/runtime/ob/session.js");
  expect(certificate.graph.files).toContain("rds/database_connection_resolution.ts");
  expect(policy.sourceContracts.find(row => row.selector === "pg-loader" && row.file === "rds/database_connection_resolution.ts")?.signature)
    .toBe("eb09bfe07a2b536cae3e041209a2a095b06f7e7be4f8f2bb7aeb51f6fd8e5852");
  expect(certificate.graph.files.some(file => file.startsWith("server/platform-probes/"))).toBe(false);
  expect(certificate.graph.files.some(file => file.startsWith("client/") || file.startsWith("packages/venue-adapter/"))).toBe(false);
});

it("rejects external root overrides/search hooks, changed processes and changed loader interpretation", () => {
  for (const name of dynamicPathEnvironmentKeys) expect(() => certifyBackendDynamicPaths(root, entries, { ...env, [name]: "uninspected" })).toThrow(/cannot cover/);
  expect(() => certifyBackendDynamicPaths(root, entries, { ...env, CHANGMEN_BACKEND_ROOT: " " })).toThrow(/cannot cover/);
  expect(() => certifyBackendDynamicPaths(root, entries, { ...env, node_options: "--require=external" })).toThrow(/cannot cover/);
  expect(() => certifyBackendDynamicPaths(root, entries.slice(1), env)).toThrow(/process entries changed/);
  const changed = structuredClone(policy); changed.sourceContracts[0].signature = "0".repeat(64);
  expect(() => certifyBackendDynamicPaths(root, entries, env, { policy: changed })).toThrow(/interpretation changed/);
  for (const file of ["server/storage/paths.ts", "server/storage/changmen_root.ts"]) {
    const changedStorage = structuredClone(policy);
    const contract = changedStorage.sourceContracts.find(row => row.file === file);
    expect(contract).toBeDefined();
    contract.signature = "0".repeat(64);
    expect(() => certifyBackendDynamicPaths(root, entries, env, { policy: changedStorage })).toThrow(/interpretation changed/);
  }
});

it("parity fails on dropped uncertainty/proofs, SDK identity changes and missing expanded targets", () => {
  expect(() => assertDynamicPathParity(certificate, structuredClone(certificate))).not.toThrow();
  for (const mutate of [r => r.records.pop(), r => r.expandedRecords.pop(), r => r.targets.pop(),
    r => { r.targets[0].sha256 = "changed"; }, r => { r.pg[0].version = "changed"; },
    r => r.preloadFiles.pop(), r => r.graph.files.pop(), r => r.bindings.calls.pop(),
    r => r.uncertified.push({ expression: "new" }), r => { r.defaultProjectClosureCertified = false; }]) {
    const selected = structuredClone(certificate); mutate(selected);
    expect(() => assertDynamicPathParity(certificate, selected)).toThrow();
  }
});

it("tracks aliases to their implementation and rejects computed, escaping and mutated loader capabilities", () => {
  const origin = { file: "loader.mjs", symbol: "requirePlatform" };
  const inspect = source => analyzePmLoaderBindings({ files: { "loader.mjs": "export function requirePlatform(...args) {}", "main.mjs": source },
    dependencies: [{ file: "main.mjs", spec: "./loader.mjs", targets: ["loader.mjs"] }], origins: [origin],
    expectedCalls: [{ file: "main.mjs", origin, arguments: ["HG", "node", "session.js"], count: 1 }] });
  expect(inspect("import { requirePlatform as load } from './loader.mjs'; const alias=load; alias('HG','node','session.js');").violations).toEqual([]);
  for (const source of [
    "import {requirePlatform as load} from './loader.mjs'; load(platform,'node','session.js');",
    "import * as loaders from './loader.mjs'; loaders[name]('HG','node','session.js');",
    "import {requirePlatform as load} from './loader.mjs'; schedule(load);",
    "import * as loaders from './loader.mjs'; loaders.requirePlatform=other;",
  ]) expect(inspect(source).violations.length).toBeGreaterThan(0);
});
