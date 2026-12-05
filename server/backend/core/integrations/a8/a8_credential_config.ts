import type { A8FileConfig, SavedA8Config, RawA8ConfigInput, A8Credentials, A8DefaultCredentials } from './config.js';

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  A8_FORWARD_SITE,
  A8_PASSWORD,
  A8_USER,
} from "./constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CONFIG_FILE = path.join(__dirname, "..", "..", "..", "data", "esport", "a8_config.json");

export function loadA8ConfigFile(): A8FileConfig | null {
  try {
    if (!fs.existsSync(CONFIG_FILE))
      return null;
    const data: A8FileConfig | null = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    if (!data?.userName || !data?.password)
      return null;
    return data;
  }
  catch {
    return null;
  }
}

export function saveA8Config({ userName, password }: RawA8ConfigInput): SavedA8Config {
  if (!userName || !password) {
    throw new Error("userName 与 password 不能为空");
  }
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  const payload = {
    userName: String(userName).trim(),
    password: String(password),
    updatedAt: Date.now(),
  };
  fs.writeFileSync(CONFIG_FILE, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

/** 默认走 A8；A8_AUTH=0 时退回本地 users.json */
export function isA8AuthEnabled(): boolean {
  if (process.env.A8_AUTH === "0")
    return false;
  return true;
}

/** 写死账号优先（对齐 A8 RMe），文件 / 环境变量可覆盖 */
export function resolveA8Credentials(body: unknown = {}): A8Credentials {
  const fileCfg = loadA8ConfigFile();
  if (fileCfg) {
    return { userName: fileCfg.userName, password: fileCfg.password };
  }
  if (process.env.A8_V4_USER && process.env.A8_V4_PASSWORD) {
    return {
      userName: process.env.A8_V4_USER,
      password: process.env.A8_V4_PASSWORD,
    };
  }
  return {
    userName: A8_USER,
    password: A8_PASSWORD,
  };
}

export function getHardcodedCredentials(): A8DefaultCredentials {
  return { userName: A8_USER, password: A8_PASSWORD };
}

export { A8_FORWARD_SITE, CONFIG_FILE };
