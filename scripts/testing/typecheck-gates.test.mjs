import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const packages = [
  "client/packages/venue-browser", "client/packages/pm-market-data-browser",
  "client/packages/client-core", "client/packages/arb-core",
  "packages/shared", "packages/api-contract",
];
const ignored = /^(?:node_modules|dist|scripts|tests|__tests__|fixtures|__fixtures__)$/;

function productionSources(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ignored.test(entry.name) ? [] : productionSources(file);
    return entry.isFile() && /\.ts$/.test(entry.name) && !/\.d\.ts$|\.(?:test|spec)\./.test(entry.name) ? [file] : [];
  });
}

function configFor(directory) {
  const config = path.join(root, directory, "tsconfig.json");
  const raw = ts.readConfigFile(config, ts.sys.readFile);
  assert.equal(raw.error, undefined);
  const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, path.dirname(config));
  assert.deepEqual(parsed.errors, []);
  return parsed;
}

for (const directory of packages) test(`${directory}: independent strict gate includes every production TS source`, () => {
  const parsed = configFor(directory);
  assert.equal(parsed.options.strict, true);
  assert.equal(parsed.options.noEmit, true);
  assert.notEqual(parsed.options.allowJs, true);
  const roots = new Set(parsed.fileNames.map(file => path.resolve(file)));
  const sources = productionSources(path.join(root, directory));
  assert(sources.length > 0);
  for (const file of sources) assert(roots.has(file), `${path.relative(root, file)} is outside its package gate`);
  for (const file of roots) assert(!path.relative(root, file).replaceAll("\\", "/").startsWith("client/web/"), "Package gate must not depend on Web ambient declarations");
});

for (const [directory, probe] of [
  ["client/packages/venue-browser", "adapter/hg/parse.ts"],
  ["client/packages/pm-market-data-browser", "src/marketData.worker.ts"],
]) test(`${directory}: a type error in a previously uncovered source fails the gate`, () => {
  const parsed = configFor(directory), file = path.join(root, directory, probe);
  const host = ts.createCompilerHost(parsed.options), read = host.readFile;
  host.readFile = name => {
    const source = read(name);
    return path.resolve(name) === file ? `${source}\nconst __gateProbe: number = "must fail";\n` : source;
  };
  const program = ts.createProgram(parsed.fileNames, parsed.options, host);
  assert(ts.getPreEmitDiagnostics(program).some(diagnostic => diagnostic.code === 2322
    && diagnostic.file && path.resolve(diagnostic.file.fileName) === file));
});

test("Web typecheck, build and test all depend on the six package gates", () => {
  const result = spawnSync(process.execPath, [path.join(root, "node_modules/turbo/bin/turbo"),
    "run", "typecheck", "build", "test", "--filter=@changmen/web", "--dry=json"], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const { tasks } = JSON.parse(result.stdout), byId = new Map(tasks.map(task => [task.taskId, task]));
  const gateIds = packages.map(directory => JSON.parse(fs.readFileSync(path.join(root, directory, "package.json"))).name + "#typecheck");
  function dependencies(id, seen = new Set()) {
    for (const dependency of byId.get(id)?.dependencies ?? []) if (!seen.has(dependency)) {
      seen.add(dependency); dependencies(dependency, seen);
    }
    return seen;
  }
  for (const task of ["typecheck", "build", "test"]) {
    const reachable = dependencies(`@changmen/web#${task}`);
    for (const gate of gateIds) {
      assert(reachable.has(gate), `${task} skips ${gate}`);
      assert.equal(byId.get(gate)?.command, "tsc -p tsconfig.json");
    }
  }
});

test("both Web and listener load the canonical SocketCluster declaration", () => {
  const declaration = path.join(root, "client/packages/venue-browser/types/socketcluster-client.d.ts");
  for (const config of ["client/web/tsconfig.app.json", "client/listener/build/tsconfig.live.json"]) {
    const configPath = path.join(root, config);
    const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(configPath, ts.sys.readFile).config, ts.sys, path.dirname(configPath));
    const program = ts.createProgram(parsed.fileNames.filter(file => file.endsWith(".d.ts")), parsed.options);
    assert(program.getSourceFiles().some(file => path.resolve(file.fileName) === declaration), `${config} misses the platform declaration`);
  }
});
