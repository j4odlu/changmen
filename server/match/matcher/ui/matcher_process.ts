import type { HeartbeatSnapshot } from "../lib/heartbeat.ts";
import type { MatcherLoopState } from "../types/matcher-loop.ts";
import type { StartMatcherProcessResult, StopMatcherProcessResult } from "../types/matcher-process.ts";
import {
  clearMatcherHeartbeat,
  isMatcherRunning,
  readMatcherHeartbeat,
  sanitizeMatcherHeartbeat,
} from "../lib/heartbeat.ts";
import { isEmbeddedMatcher } from "../runtime_ports.ts";
import {
  getMatcherLoopState,
  startMatcherLoop,
  stopMatcherLoop,
} from "../loop.ts";

function remoteMatcherHeartbeat(): HeartbeatSnapshot | null {
  const hb = sanitizeMatcherHeartbeat(readMatcherHeartbeat());
  if (!hb || !isMatcherRunning(hb))
    return null;
  if (Number(hb.pid) === process.pid)
    return null;
  return hb;
}

export async function startMatcherProcess(): Promise<StartMatcherProcessResult> {
  const state = getMatcherLoopState();
  if (state.running) {
    return {
      ok: true,
      pid: state.pid,
      source: "embedded",
      warning: "匹配循环已在运行",
    };
  }

  const remote = remoteMatcherHeartbeat();
  if (remote) {
    return {
      ok: false,
      error: `合并循环已在 web 进程运行（PID ${remote.pid}）`,
      pid: remote.pid,
      source: "embedded",
    };
  }

  if (!isEmbeddedMatcher()) {
    return {
      ok: false,
      error: "合并循环由内嵌 web 进程管理，请使用 npm run web 启动",
    };
  }

  return { ...(await startMatcherLoop()), source: "embedded" };
}

export async function stopMatcherProcess(): Promise<StopMatcherProcessResult> {
  const state = getMatcherLoopState();
  if (!state.running) {
    const remote = remoteMatcherHeartbeat();
    if (remote) {
      return {
        ok: false,
        error: `合并循环在 web 进程运行（PID ${remote.pid}），请重启 web 进程停止`,
        pid: remote.pid,
      };
    }
    return { ok: false, error: "匹配循环未运行" };
  }

  const result = stopMatcherLoop();
  clearMatcherHeartbeat();
  return { ...result, source: "embedded" };
}

export function isManagedByServer(): boolean {
  return getMatcherLoopState().running;
}

export function getManagedMatcherPid(): number | null {
  const state = getMatcherLoopState();
  return state.running ? state.pid : null;
}

export function getEmbeddedMatcherState(): MatcherLoopState {
  return getMatcherLoopState();
}
