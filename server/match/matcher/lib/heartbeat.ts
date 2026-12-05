import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

/** Fields read by liveness checks; other JSON metadata is retained. */
export interface HeartbeatSnapshot {
  readonly pid?: number;
  readonly lastRun?: number;
  readonly intervalMs?: number;
  readonly [key: string]: unknown;
}

export interface HeartbeatWriteInput {
  readonly matchCount?: number | null;
  readonly intervalMs?: number | null;
  readonly builtAt?: string | number | null;
  readonly pid?: number;
}

export interface ComposerHeartbeatWriteInput extends HeartbeatWriteInput {
  readonly wrote?: unknown;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Tests must never overwrite a running backend's single-writer heartbeat.
const testHeartbeat = process.env.VITEST === "true" || process.env.NODE_ENV === "test";
const heartbeatDirectory = testHeartbeat
  ? fs.mkdtempSync(path.join(os.tmpdir(), "changmen-test-heartbeat-"))
  : path.join(__dirname, "..");
if (testHeartbeat) {
  process.on("exit", () => {
    if (path.dirname(path.resolve(heartbeatDirectory)) === path.resolve(os.tmpdir())
      && path.basename(heartbeatDirectory).startsWith("changmen-test-heartbeat-"))
      fs.rmSync(heartbeatDirectory, { recursive: true, force: true });
  });
}
export const HEARTBEAT_PATH = path.join(heartbeatDirectory, ".matcher-heartbeat.json");
export const COMPOSER_HEARTBEAT_PATH = path.join(heartbeatDirectory, ".composer-heartbeat.json");
export const STALE_FACTOR = 2.5;

export function isPidAlive(pid: number | null | undefined): boolean {
  if (!pid || pid <= 0)
    return false;
  if (process.platform === "win32") {
    try {
      const out = execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/NH"], {
        encoding: "utf8",
        windowsHide: true,
      });
      return out.includes(String(pid));
    }
    catch {
      return false;
    }
  }
  try {
    process.kill(pid, 0);
    return true;
  }
  catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

// ── matcher 调度心跳 ─────────────────────────────────────────────────────────

export function writeMatcherHeartbeat({ matchCount, intervalMs, builtAt, pid = process.pid }: HeartbeatWriteInput): void {
  const payload = {
    pid,
    mode: "embedded",
    lastRun: Date.now(),
    intervalMs: intervalMs || 30_000,
    matchCount: matchCount ?? null,
    builtAt: builtAt ?? null,
  };
  fs.writeFileSync(HEARTBEAT_PATH, JSON.stringify(payload));
}

/** @deprecated 内嵌模式下恒为 false，保留供测试兼容 */
export function isPanelProcessHeartbeat(): false {
  return false;
}

/**
 * 丢弃已退出进程的心跳。
 * @returns {object|null} 仍有效的匹配脚本心跳
 */
export function sanitizeMatcherHeartbeat<T extends HeartbeatSnapshot | null | undefined>(hb: T, _panelPid = process.pid): T | null {
  if (!hb)
    return null;
  if (hb.pid && !isPidAlive(hb.pid)) {
    clearMatcherHeartbeat();
    return null;
  }
  return hb;
}

export function readMatcherHeartbeat(): HeartbeatSnapshot | null {
  try {
    if (!fs.existsSync(HEARTBEAT_PATH))
      return null;
    return JSON.parse(fs.readFileSync(HEARTBEAT_PATH, "utf8")) as HeartbeatSnapshot | null;
  }
  catch {
    return null;
  }
}

export function isMatcherRunning(hb: HeartbeatSnapshot | null | undefined, now = Date.now()): boolean {
  if (!hb?.lastRun)
    return false;
  const ageMs = now - hb.lastRun;
  if (ageMs > (hb.intervalMs || 30_000) * STALE_FACTOR)
    return false;
  if (hb.pid && !isPidAlive(hb.pid))
    return false;
  return true;
}

export function clearMatcherHeartbeat(): void {
  try {
    if (fs.existsSync(HEARTBEAT_PATH))
      fs.unlinkSync(HEARTBEAT_PATH);
  }
  catch {
    /* best effort */
  }
}

// ── composer 合场心跳 ────────────────────────────────────────────────────────

export function writeComposerHeartbeat({
  matchCount,
  intervalMs,
  builtAt,
  pid = process.pid,
  wrote = false,
}: ComposerHeartbeatWriteInput): void {
  fs.writeFileSync(COMPOSER_HEARTBEAT_PATH, JSON.stringify({
    pid,
    mode: "composer",
    lastRun: Date.now(),
    intervalMs: intervalMs || 30_000,
    matchCount: matchCount ?? null,
    builtAt: builtAt ?? null,
    wrote: !!wrote,
  }));
}

export function readComposerHeartbeat(): HeartbeatSnapshot | null {
  try {
    if (!fs.existsSync(COMPOSER_HEARTBEAT_PATH))
      return null;
    return JSON.parse(fs.readFileSync(COMPOSER_HEARTBEAT_PATH, "utf8")) as HeartbeatSnapshot | null;
  }
  catch {
    return null;
  }
}

export function clearComposerHeartbeat(): void {
  try {
    if (fs.existsSync(COMPOSER_HEARTBEAT_PATH))
      fs.unlinkSync(COMPOSER_HEARTBEAT_PATH);
  }
  catch { /* best effort */ }
}

/**
 * 丢弃已退出进程留下的 WRITE 心跳，避免重启后被 90s 窗口误挡。
 * @returns {object|null} 仍有效的心跳
 */
export function sanitizeComposerHeartbeat(): HeartbeatSnapshot | null;
export function sanitizeComposerHeartbeat(hb: undefined): HeartbeatSnapshot | null;
export function sanitizeComposerHeartbeat<T extends HeartbeatSnapshot | null>(hb: T): T | null;
export function sanitizeComposerHeartbeat(hb: HeartbeatSnapshot | null = readComposerHeartbeat()): HeartbeatSnapshot | null {
  if (!hb)
    return null;
  const pid = Number(hb.pid) || 0;
  if (pid && !isPidAlive(pid)) {
    clearComposerHeartbeat();
    return null;
  }
  return hb;
}
