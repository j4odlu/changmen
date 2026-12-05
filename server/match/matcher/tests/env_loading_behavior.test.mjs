import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "vitest";
import { runEnvFixtures } from "./helpers/env_loader_fixture.mjs";

function one(spec) {
  const result = runEnvFixtures([spec]);
  assert.equal(result.realEnvAttempts, 0);
  assert.equal(result.networkAttempts, 0);
  assert.equal(result.databaseImportAttempts, 0);
  assert.equal(result.cleanupVerified, true);
  return result.observations[0];
}
const configs = observation => observation.calls.filter(call => call[0] === "config").map(call => call[1]);
const env = observation => observation.stages.at(-1).env;

describe("environment loader behavior preserved during TS migration", () => {
  it("matcher prefers its package file and stops after obtaining a database address", () => {
    const value = one({ files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher", backend: "DATABASE_URL=backend\nBACKEND_ONLY=1" } });
    assert.deepEqual(configs(value), ["matcher"]);
    assert.equal(env(value).DATABASE_URL, "matcher");
    assert.equal(env(value).BACKEND_ONLY, undefined);
    assert.equal(value.exports.env.MATCHER_ROOT, path.join("<fixture-root>", "server/match/matcher"));
  });

  it("matcher attempts its missing package file before backend", () => {
    const value = one({ files: { backend: "DATABASE_URL=backend" } });
    assert.deepEqual(configs(value), ["matcher", "backend"]);
    assert.equal(env(value).DATABASE_URL, "backend");
  });

  it("matcher layers backend without overriding values already loaded", () => {
    const value = one({ files: { matcher: "SHARED=matcher\nMATCHER_ONLY=1", backend: "SHARED=backend\nDATABASE_URL=backend\nBACKEND_ONLY=1" } });
    assert.deepEqual(configs(value), ["matcher", "backend"]);
    assert.equal(env(value).SHARED, "matcher");
    assert.equal(env(value).BACKEND_ONLY, "1");
  });

  it("all three database keys stop matcher loading using legacy truthiness", () => {
    for (const key of ["DATABASE_URL", "DATABASE_URL_PUBLIC", "DATABASE_URL_INTERNAL"]) {
      const value = one({ files: { matcher: key + "=0", backend: "BACKEND_ONLY=1" } });
      assert.deepEqual(configs(value), ["matcher"]);
      assert.equal(env(value)[key], "0");
    }
  });

  it("preexisting database addresses still allow the first matcher config attempt", () => {
    const value = one({ initial: { DATABASE_URL: "external", SHARED: "external" }, files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher\nMATCHER_ONLY=1", backend: "BACKEND_ONLY=1" } });
    assert.deepEqual(configs(value), ["matcher"]);
    assert.equal(env(value).DATABASE_URL, "external");
    assert.equal(env(value).MATCHER_ONLY, "1");
  });

  it("empty database values continue loading but remain protected from override", () => {
    const value = one({ files: { matcher: "DATABASE_URL=", backend: "DATABASE_URL=backend\nBACKEND_ONLY=1" } });
    assert.deepEqual(configs(value), ["matcher", "backend"]);
    assert.equal(env(value).DATABASE_URL, "");
    assert.equal(env(value).BACKEND_ONLY, "1");
  });

  it("composer prefers backend and stops even without a database key", () => {
    const value = one({ modules: ["env_composer"], files: { backend: "SELECTED=backend", matcher: "DATABASE_URL=matcher", root: "ROOT_ONLY=1" } });
    assert.deepEqual(configs(value), ["backend"]);
    assert.equal(env(value).SELECTED, "backend");
    assert.equal(env(value).DATABASE_URL, undefined);
    assert.deepEqual(value.exports.env_composer.names, []);
  });

  it("composer falls back to matcher then root, and does nothing when all are absent", () => {
    for (const key of ["matcher", "root"]) {
      const value = one({ modules: ["env_composer"], files: { [key]: "SELECTED=" + key } });
      assert.deepEqual(configs(value), [key]);
      assert.equal(env(value).SELECTED, key);
    }
    assert.deepEqual(configs(one({ modules: ["env_composer"] })), []);
  });

  it("an existing unreadable or directory backend file stops composer fallback", () => {
    for (const files of [{ backend: "<directory>", matcher: "SHOULD_NOT_LOAD=1" }, { backend: "SELECTED=backend", matcher: "SHOULD_NOT_LOAD=1" }]) {
      const value = one({ modules: ["env_composer"], files, fail: { method: "readFileSync", key: "backend" } });
      assert.deepEqual(configs(value), ["backend"]);
      assert.equal(env(value).SHOULD_NOT_LOAD, undefined);
      assert.equal(value.stages[0].error, undefined);
    }
  });

  it("keeps installed dotenv parsing for quotes, duplicate keys, comments and export", () => {
    const value = one({ files: { matcher: '\uFEFFexport DATABASE_URL="fixture"\nDUP=first\nDUP=last\nQUOTED="a # b"\nCOMMENT=value # ignored\nMULTILINE="line1\\nline2"\n' } });
    assert.equal(env(value).DUP, "last");
    assert.equal(env(value).QUOTED, "a # b");
    assert.equal(env(value).COMMENT, "value");
    assert.equal(env(value).MULTILINE, "line1\nline2");
  });

  it("keeps module execution order and import caching", () => {
    const first = one({ modules: ["env", "env_composer", "env"], files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher", backend: "DATABASE_URL=backend\nSHARED=backend" }, checkCjs: true });
    const second = one({ modules: ["env_composer", "env"], files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher", backend: "DATABASE_URL=backend\nSHARED=backend" }, checkCjs: true });
    assert.deepEqual(configs(first), ["matcher", "backend"]);
    assert.equal(env(first).SHARED, "matcher");
    assert.deepEqual(configs(second), ["backend", "matcher"]);
    assert.equal(env(second).SHARED, "backend");
  });

  it("propagates config throws and composer existence errors without adding fallback", () => {
    const thrown = one({ throwConfigAt: 1, files: { matcher: "DATABASE_URL=matcher", backend: "DATABASE_URL=backend" } });
    assert.match(thrown.stages[0].error.message, /synthetic config throw/);
    assert.deepEqual(configs(thrown), ["matcher"]);
    const existence = one({ modules: ["env_composer"], fail: { method: "existsSync", key: "backend" } });
    assert.match(existence.stages[0].error.message, /synthetic existsSync failure/);
    assert.deepEqual(configs(existence), []);
  });
});
