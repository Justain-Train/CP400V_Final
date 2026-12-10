// Shared settings for the browser checks. Nothing here is a secret: the demo password is public by design
// (see prototype/.env.example) and is read at runtime, never hard-coded.
//
//   BASE_URL         frontend URL (default http://localhost:<HATCH_HTTP_PORT>, port from the env or prototype/.env, else 8080)
//   API_URL          API base (default <BASE_URL>/api, i.e. through Nginx)
//   DEMO_PASSWORD    demo account password (default: DEMO_PASSWORD from prototype/.env)
//   CHROME_PATH      local Chrome or Edge executable (default: the usual Chrome path for this OS)
//   OUT              screenshot folder (default: the first command-line argument, else tests/e2e/out)
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function readEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

const dotenv = readEnvFile(resolve(here, "../../prototype/.env"));
const port = process.env.HATCH_HTTP_PORT || dotenv.HATCH_HTTP_PORT || "8080";

export const BASE = (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, "");
export const API = (process.env.API_URL || `${BASE}/api`).replace(/\/+$/, "");
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || dotenv.DEMO_PASSWORD || "";

const defaultChrome = {
  win32: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  linux: "/usr/bin/google-chrome",
}[process.platform];
export const CHROME_PATH = process.env.CHROME_PATH || defaultChrome;

/** Screenshot folder: the given argument, else OUT, else tests/e2e/out. Created if missing. */
export function outDir(arg) {
  const dir = resolve(arg || process.env.OUT || resolve(here, "out"));
  mkdirSync(dir, { recursive: true });
  return dir;
}
