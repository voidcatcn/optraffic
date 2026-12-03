import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const COMMON_GAME_PATHS = [
  "D:\\Games\\Trafficity\\Trafficity.exe",
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Trafficity\\Trafficity.exe",
  "C:\\Program Files\\Steam\\steamapps\\common\\Trafficity\\Trafficity.exe",
];

export function findTrafficityExecutable(explicitPath) {
  const candidates = [explicitPath, process.env.TRAFFICITY_EXE, ...COMMON_GAME_PATHS].filter(Boolean);
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (existsSync(resolved)) return resolved;
  }
  throw new Error("Trafficity.exe not found. Pass --exe or set TRAFFICITY_EXE.");
}

export function isTrafficityRunning() {
  try {
    const output = execFileSync("tasklist.exe", ["/FI", "IMAGENAME eq Trafficity.exe", "/FO", "CSV", "/NH"], {
      encoding: "utf8",
      windowsHide: true,
    });
    return /Trafficity\.exe/i.test(output);
  } catch {
    return false;
  }
}

export async function isDevToolsPortAvailable(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(800),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function launchTrafficity({ exe, port, testUrl = null }) {
  if (await isDevToolsPortAvailable(port)) {
    return { spawned: false, pid: null, exe };
  }
  if (isTrafficityRunning()) {
    throw new Error(
      "Trafficity is already running without a DevTools port. Save, exit the game, then run optraffic again.",
    );
  }

  const args = [`--remote-debugging-port=${port}`];
  if (testUrl) args.push(`--url=${testUrl}`);

  const child = spawn(exe, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
  return { spawned: true, pid: child.pid ?? null, exe };
}

export async function waitForDevToolsPort(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isDevToolsPortAvailable(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Trafficity did not open DevTools port ${port} within ${timeoutMs} ms`);
}
