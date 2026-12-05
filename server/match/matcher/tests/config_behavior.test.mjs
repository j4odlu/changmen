import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "vitest";

function readConfig(env = {}, lateEnv = {}) {
  const source = `
import assert from 'node:assert/strict';
import net from 'node:net';
import {registerHooks} from 'node:module';
let dbStubs=0,networkAttempts=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in config characterization');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,context,next){
 if(spec==='@changmen/db'){dbStubs++;return {url:'data:text/javascript,export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=3600000;',shortCircuit:true};}
 return next(spec,context);
}});
for(const key of ['NODE_ENV','MATCHER_INTERVAL_MS','MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS','MATCHER_PRUNE_INTERVAL_MS','MATCHER_UI_PORT','PIPEI_PORT','MATCH_COMPOSER_INTERVAL_MS','MATCH_COMPOSER_ARCHIVE_INTERVAL_MS','MATCH_COMPOSER_WRITE','MATCH_COMPOSER_STICKY_ORIENTATION','MATCH_PROJECTOR_STICKY_ORIENTATION','MATCH_COMPOSER_REANCHOR','MATCH_PROJECTOR_REANCHOR','COMPOSER_PB_ROTNUM_COLLAPSE','MATCHER_SKIP_AUTH'])delete process.env[key];
Object.assign(process.env,JSON.parse(process.argv[1]));
const config=await import('./lib/config.ts');
function snapshot(){
 return {
  constants:Object.fromEntries(Object.entries(config).filter(([,value])=>typeof value==='number')),
  production:config.isMatcherProduction(),write:config.isComposerWriteEnabled(),
  sticky:config.isComposerStickyOrientation(),reanchor:config.isComposerForceReanchor(),
  pb:config.isComposerPbRotnumCollapse(),skipAuth:config.isMatcherSkipAuthEnabled(),
 };
}
const initial=snapshot();Object.assign(process.env,JSON.parse(process.argv[2]));const late=snapshot();
assert.equal(dbStubs,1);assert.equal(networkAttempts,0);
console.log(JSON.stringify({initial,late},(_key,value)=>typeof value==='number'&&(!Number.isFinite(value)||Object.is(value,-0))?{number:Object.is(value,-0)?'-0':String(value)}:value));
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source, JSON.stringify(env), JSON.stringify(lateEnv)], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

describe("config behavior preserved during TS migration", () => {
  it("retains defaults and default dry-run/auth behavior", () => {
    assert.deepEqual(readConfig().initial, {
      constants: { COMPOSER_ARCHIVE_INTERVAL_MS: 3600000, COMPOSER_INTERVAL_MS: 30000, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000, MATCHER_INTERVAL_MS: 30000, MATCHER_UI_PORT: 4567 },
      production: false, write: false, sticky: false, reanchor: false, pb: true, skipAuth: false,
    });
  });

  it("preserves interval and port priorities and legacy fallbacks", () => {
    const env = { MATCHER_INTERVAL_MS: "11", MATCH_COMPOSER_INTERVAL_MS: "22", MATCHER_UI_PORT: "33", PIPEI_PORT: "44" };
    assert.deepEqual(readConfig(env).initial.constants, { COMPOSER_ARCHIVE_INTERVAL_MS: 3600000, COMPOSER_INTERVAL_MS: 22, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000, MATCHER_INTERVAL_MS: 11, MATCHER_UI_PORT: 33 });
    const fallback = readConfig({ ...env, MATCH_COMPOSER_INTERVAL_MS: "", MATCHER_UI_PORT: "" }).initial.constants;
    assert.equal(fallback.COMPOSER_INTERVAL_MS, 11); assert.equal(fallback.MATCHER_UI_PORT, 44);
  });

  it("retains the distinct matcher and composer archive fallback chains", () => {
    const env = { MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: "11", MATCHER_PRUNE_INTERVAL_MS: "22", MATCH_COMPOSER_ARCHIVE_INTERVAL_MS: "33" };
    let values = readConfig(env).initial.constants;
    assert.equal(values.MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS, 11); assert.equal(values.COMPOSER_ARCHIVE_INTERVAL_MS, 33);
    values = readConfig({ ...env, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: "", MATCH_COMPOSER_ARCHIVE_INTERVAL_MS: "" }).initial.constants;
    assert.equal(values.MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS, 22); assert.equal(values.COMPOSER_ARCHIVE_INTERVAL_MS, 3600000);
  });

  it("keeps numeric conversion without adding clamps or invalid-value fallbacks", () => {
    for (const [value, expected] of [["0", 0], [" ", 0], ["-1", -1], ["1.5", 1.5], ["invalid", { number: "NaN" }], ["Infinity", { number: "Infinity" }], ["-0", { number: "-0" }]]) {
      const constants = readConfig({ MATCHER_INTERVAL_MS: value, MATCHER_UI_PORT: value }).initial.constants;
      assert.deepEqual(constants.MATCHER_INTERVAL_MS, expected); assert.deepEqual(constants.COMPOSER_INTERVAL_MS, expected); assert.deepEqual(constants.MATCHER_UI_PORT, expected);
    }
  });

  it("requires the exact trimmed write flag rather than truthy text", () => {
    for (const value of ["1", " 1 "]) assert.equal(readConfig({ MATCH_COMPOSER_WRITE: value }).initial.write, true);
    for (const value of ["", "0", "true", "01"]) assert.equal(readConfig({ MATCH_COMPOSER_WRITE: value }).initial.write, false);
  });

  it("preserves preferred versus legacy sticky/reanchor switches including whitespace", () => {
    for (const [preferred, legacy, expected] of [["", "1", true], ["0", "1", false], [" ", "1", false], [" 1 ", "0", true]]) {
      const value = readConfig({ MATCH_COMPOSER_STICKY_ORIENTATION: preferred, MATCH_PROJECTOR_STICKY_ORIENTATION: legacy, MATCH_COMPOSER_REANCHOR: preferred, MATCH_PROJECTOR_REANCHOR: legacy }).initial;
      assert.equal(value.sticky, expected); assert.equal(value.reanchor, expected);
    }
  });

  it("disables PB collapse only for exact trimmed zero", () => {
    for (const value of ["0", " 0 "]) assert.equal(readConfig({ COMPOSER_PB_ROTNUM_COLLAPSE: value }).initial.pb, false);
    for (const value of ["", " ", "false", "00", "1"]) assert.equal(readConfig({ COMPOSER_PB_ROTNUM_COLLAPSE: value }).initial.pb, true);
  });

  it("retains production normalization and the development/test auth bypass gate", () => {
    for (const [NODE_ENV, production, skipAuth] of [["production", true, false], [" Production ", true, false], [" development ", false, true], ["TEST", false, true], ["", false, false], ["staging", false, false]]) {
      const value = readConfig({ NODE_ENV, MATCHER_SKIP_AUTH: " 1 " }).initial;
      assert.equal(value.production, production); assert.equal(value.skipAuth, skipAuth);
    }
    assert.equal(readConfig({ NODE_ENV: "test", MATCHER_SKIP_AUTH: "true" }).initial.skipAuth, false);
  });

  it("captures constants at import while reading switches on each call", () => {
    const value = readConfig({ MATCHER_INTERVAL_MS: "11", NODE_ENV: "test" }, { MATCHER_INTERVAL_MS: "22", MATCH_COMPOSER_WRITE: "1", MATCHER_SKIP_AUTH: "1", COMPOSER_PB_ROTNUM_COLLAPSE: "0" });
    assert.deepEqual(value.late.constants, value.initial.constants);
    assert.deepEqual([value.initial.write, value.late.write, value.initial.skipAuth, value.late.skipAuth, value.initial.pb, value.late.pb], [false, true, false, true, true, false]);
  });
});
