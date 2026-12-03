import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const INJECTION_PATH = fileURLToPath(new URL("./injected.js", import.meta.url));
const OVERLAY_PATH = fileURLToPath(new URL("./overlay.js", import.meta.url));
let injectionSourcePromise;

function getInjectionSource() {
  injectionSourcePromise ??= Promise.all([
    readFile(INJECTION_PATH, "utf8"),
    readFile(OVERLAY_PATH, "utf8"),
  ]).then(([core, overlay]) => `${core}\n${overlay}`);
  return injectionSourcePromise;
}

function bootstrapSource(config) {
  return `window.__OPTRAFFIC_BOOTSTRAP__ = ${JSON.stringify(config)};\n`;
}

export async function injectBeforeDocument(client, config, { reload = true, onConsole = null } = {}) {
  const injection = await getInjectionSource();
  await client.send("Runtime.enable");
  await client.send("Page.enable");

  if (onConsole) {
    client.on("Runtime.consoleAPICalled", (params) => {
      const text = (params.args ?? []).map((arg) => arg.value ?? arg.description ?? "").join(" ");
      if (text.includes("[optraffic]")) onConsole(text);
    });
  }

  await client.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `${bootstrapSource(config)}${injection}`,
    runImmediately: true,
  });

  if (reload) await client.send("Page.reload", { ignoreCache: false });
  else await client.evaluate(`${bootstrapSource(config)}${injection}`);

  await waitForApi(client);
  if (config.preset) await applyPreset(client, config.preset);
  return readStatus(client);
}

export async function waitForApi(client, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const installed = await client.evaluate("Boolean(window.__optraffic?.version)");
      if (installed) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`optraffic injection did not become ready${lastError ? `: ${lastError.message}` : ""}`);
}

export async function readStatus(client) {
  const json = await client.evaluate(
    "JSON.stringify(window.__optraffic?.status?.() ?? { installed: false })",
  );
  return JSON.parse(json);
}

export async function applyPreset(client, preset) {
  await client.evaluate(`window.__optraffic.setPreset(${JSON.stringify(preset)})`);
  return readStatus(client);
}

export async function applyConfig(client, config) {
  await client.evaluate(`window.__optraffic.setConfig(${JSON.stringify(config)})`);
  return readStatus(client);
}

export async function disableInjection(client) {
  await client.evaluate("window.__optraffic?.disable?.()");
  return readStatus(client);
}

export async function clearResolutionOverride(client) {
  await client.evaluate("window.__optraffic?.setResolutionOne?.(false)");
  return readStatus(client);
}
