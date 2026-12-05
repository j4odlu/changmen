import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { ensureWinConsoleUtf8 } from "./win_console_utf8.ts";

vi.mock("node:child_process", () => ({ spawnSync: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

function run({ platform = "win32", root, spawnError, stdoutError, missingStdout = false, getterError } = {}) {
  const trace = [];
  const stream = name => ({ setDefaultEncoding(encoding) { trace.push([name, encoding, this === streams[name]]); if (name === "stdout" && stdoutError) throw stdoutError; } });
  const streams = { stdout: null, stderr: null };
  streams.stdout = missingStdout ? undefined : stream("stdout");
  streams.stderr = stream("stderr");
  if (getterError) Object.defineProperty(streams.stdout, "setDefaultEncoding", { get() { throw getterError; } });
  vi.mocked(spawnSync).mockImplementation((...args) => { trace.push(["spawn", ...args]); if (spawnError) throw spawnError; return { error: new Error("exit error remains ignored") }; });
  vi.stubGlobal("process", { platform, env: { SystemRoot: root }, ...streams });
  let error;
  try { ensureWinConsoleUtf8(); } catch (value) { error = value; }
  finally { vi.unstubAllGlobals(); }
  return { trace, error };
}

describe("Windows console startup compatibility", () => {
  it("does nothing on other platforms", () => {
    expect(run({ platform: "linux" })).toEqual({ trace: [], error: undefined });
  });
  it("keeps inherited console IO, hidden window and encoding order", () => {
    expect(run({ root: "D:\\Windows" })).toEqual({ error: undefined, trace: [
      ["spawn", "D:\\Windows\\System32\\chcp.com", ["65001"], { stdio: "inherit", windowsHide: true }],
      ["stdout", "utf8", true], ["stderr", "utf8", true],
    ] });
  });
  it("uses the original SystemRoot fallback", () => {
    expect(run().trace[0][1]).toBe("C:\\Windows\\System32\\chcp.com");
  });
  it("continues both encodings when spawning throws", () => {
    const result = run({ spawnError: new Error("spawn failure") });
    expect(result.error).toBeUndefined();
    expect(result.trace.slice(1)).toEqual([["stdout", "utf8", true], ["stderr", "utf8", true]]);
  });
  it("continues stderr when stdout encoding throws or stdout is absent", () => {
    for (const options of [{ stdoutError: new Error("encoding failure") }, { missingStdout: true }]) {
      const result = run(options);
      expect(result.error).toBeUndefined();
      expect(result.trace.at(-1)).toEqual(["stderr", "utf8", true]);
    }
  });
  it("preserves an encoding getter failure outside the original try block", () => {
    const error = new Error("encoding getter");
    const result = run({ getterError: error });
    expect(result.error).toBe(error);
    expect(result.trace).toHaveLength(1);
  });
});
