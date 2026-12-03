#!/usr/bin/env node
import { CdpClient, getTargets, waitForGameTarget } from "./cdp.js";
import {
  findTrafficityExecutable,
  isDevToolsPortAvailable,
  isTrafficityRunning,
  launchTrafficity,
  waitForDevToolsPort,
} from "./game.js";
import {
  applyConfig,
  applyPreset,
  clearResolutionOverride,
  disableInjection,
  injectBeforeDocument,
  readStatus,
} from "./injector.js";

const PRESETS = {
  quality: { fpsCap: 120, adaptive: false, pauseSkip: true, backgroundFreeze: true, autoNormalSpeed: false, renderToggles: false, adaptiveDetail: false, maxAutoDetailLevel: 1, lowDetail: false, hideCars: false, carFrameStride: 1, maxCarFrameStride: 3, resolutionOne: false },
  balanced: { fpsCap: 60, adaptive: true, pauseSkip: true, backgroundFreeze: true, autoNormalSpeed: false, renderToggles: false, adaptiveDetail: false, maxAutoDetailLevel: 1, lowDetail: false, hideCars: false, carFrameStride: 1, maxCarFrameStride: 3, resolutionOne: false },
  performance: { fpsCap: 45, adaptive: true, pauseSkip: true, backgroundFreeze: true, autoNormalSpeed: true, renderToggles: false, adaptiveDetail: false, maxAutoDetailLevel: 2, lowDetail: false, hideCars: false, carFrameStride: 2, maxCarFrameStride: 3, resolutionOne: false },
  extreme: { fpsCap: 30, adaptive: true, pauseSkip: true, backgroundFreeze: true, autoNormalSpeed: true, renderToggles: false, adaptiveDetail: false, maxAutoDetailLevel: 3, lowDetail: false, hideCars: false, carFrameStride: 3, maxCarFrameStride: 4, resolutionOne: false },
};

function parseArgs(argv) {
  const options = {
    port: 9223,
    preset: "balanced",
    json: false,
    reload: false,
    soft: false,
    verbose: false,
  };
  let command = "launch";
  if (argv[0] && !argv[0].startsWith("-")) command = argv.shift();
  if (command === "preset" && argv[0] && !argv[0].startsWith("-")) options.presetName = argv.shift();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };

    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--port") options.port = Number(next());
    else if (arg === "--exe") options.exe = next();
    else if (arg === "--preset") options.preset = next();
    else if (arg === "--fps") options.fps = Number(next());
    else if (arg === "--paused-fps") options.pausedFps = Number(next());
    else if (arg === "--hidden-fps") options.hiddenFps = Number(next());
    else if (arg === "--stride") options.stride = Number(next());
    else if (arg === "--adaptive") options.adaptive = true;
    else if (arg === "--no-adaptive") options.adaptive = false;
    else if (arg === "--pause-skip") options.pauseSkip = true;
    else if (arg === "--no-pause-skip") options.pauseSkip = false;
    else if (arg === "--low-res") options.lowRes = true;
    else if (arg === "--no-low-res") options.lowRes = false;
    else if (arg === "--low-detail") options.lowDetail = true;
    else if (arg === "--no-low-detail") options.lowDetail = false;
    else if (arg === "--hide-cars") options.hideCars = true;
    else if (arg === "--no-hide-cars") options.hideCars = false;
    else if (arg === "--background-freeze") options.backgroundFreeze = true;
    else if (arg === "--no-background-freeze") options.backgroundFreeze = false;
    else if (arg === "--auto-normal-speed") options.autoNormalSpeed = true;
    else if (arg === "--no-auto-normal-speed") options.autoNormalSpeed = false;
    else if (arg === "--adaptive-detail") options.adaptiveDetail = true;
    else if (arg === "--no-adaptive-detail") options.adaptiveDetail = false;
    else if (arg === "--max-auto-detail") options.maxAutoDetail = Number(next());
    else if (arg === "--reload") options.reload = true;
    else if (arg === "--soft") options.soft = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--verbose") options.verbose = true;
    else if (arg === "--test-url") options.testUrl = next();
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
    throw new Error(`Invalid --port: ${options.port}`);
  }
  if (!PRESETS[options.preset]) throw new Error(`Unknown preset: ${options.preset}`);
  return { command, options };
}

function buildConfig(options) {
  const config = { ...PRESETS[options.preset], preset: options.preset, log: true };
  if (Number.isFinite(options.fps)) config.fpsCap = options.fps;
  if (Number.isFinite(options.pausedFps)) config.pausedFpsCap = options.pausedFps;
  if (Number.isFinite(options.hiddenFps)) config.hiddenFpsCap = options.hiddenFps;
  if (Number.isFinite(options.stride)) config.carFrameStride = options.stride;
  if (typeof options.adaptive === "boolean") config.adaptive = options.adaptive;
  if (typeof options.pauseSkip === "boolean") config.pauseSkip = options.pauseSkip;
  if (typeof options.lowRes === "boolean") config.resolutionOne = options.lowRes;
  if (typeof options.lowDetail === "boolean") config.lowDetail = options.lowDetail;
  if (typeof options.hideCars === "boolean") config.hideCars = options.hideCars;
  if (typeof options.backgroundFreeze === "boolean") config.backgroundFreeze = options.backgroundFreeze;
  if (typeof options.autoNormalSpeed === "boolean") config.autoNormalSpeed = options.autoNormalSpeed;
  if (typeof options.adaptiveDetail === "boolean") config.adaptiveDetail = options.adaptiveDetail;
  if (Number.isFinite(options.maxAutoDetail)) config.maxAutoDetailLevel = options.maxAutoDetail;
  if (options.lowDetail === true || options.hideCars === true || options.adaptiveDetail === true || options.lowRes === true) {
    config.renderToggles = true;
  }
  return config;
}

function printStatus(status, options) {
  if (options.json) {
    console.log(JSON.stringify(status, null, 2));
    return;
  }
  const workers = Object.entries(status.workers ?? {}).map(([name, count]) => `${name}:${count}`).join(", ") || "none";
  console.log(`optraffic ${status.version ?? "?"} | FPS ${status.fps ?? 0} | frame ${status.frameGapMs ?? 0} ms`);
  console.log(`fpsCap=${status.fpsCap} adaptive=${status.adaptive} stride=${status.carFrameStride} pauseSkip=${status.pauseSkip}`);
  console.log(`backgroundFreeze=${status.backgroundFreeze} autoNormalSpeed=${status.autoNormalSpeed} lowDetail=${status.lowDetail} hideCars=${status.hideCars}`);
  console.log(`adaptiveDetail=${status.adaptiveDetail} autoDetailLevel=${status.autoDetailLevel} effectiveDetailLevel=${status.effectiveDetailLevel}`);
  if (status.loading) console.log("loading=true：加载期间 worker 抽帧已暂时禁用");
  if (status.effectiveWorkerMode) {
    console.log(`effectiveWorkerMode pauseSkip=${status.effectiveWorkerMode.pauseSkip} stride=${status.effectiveWorkerMode.carFrameStride}`);
  }
  console.log(`workers=${workers} resolutionOne=${status.resolutionOne}`);
  if (status.tuneEvents?.length) {
    const latest = status.tuneEvents[status.tuneEvents.length - 1];
    console.log(`lastTune=${latest.message ?? latest.type}`);
  }
}

async function connect(port) {
  if (!(await isDevToolsPortAvailable(port))) {
    throw new Error(`DevTools port ${port} is not open. Start the game through optraffic launch.`);
  }
  const target = await waitForGameTarget(port, 10_000);
  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  return { client, target };
}

async function commandLaunch(options) {
  const config = buildConfig(options);
  const exe = findTrafficityExecutable(options.exe);
  if (await isDevToolsPortAvailable(options.port)) {
    throw new Error(
      `Trafficity 已在使用 DevTools 端口 ${options.port}。launch 不会重载当前会话；如确实要重载，请先保存，再显式运行 attach --reload。`,
    );
  } else if (isTrafficityRunning()) {
    throw new Error("Trafficity 已经在运行，但没有 DevTools 端口。请先保存并完全退出游戏，再运行 optraffic。");
  } else {
    const launched = await launchTrafficity({ exe, port: options.port, testUrl: options.testUrl });
    console.log(`已启动 Trafficity${launched.pid ? ` (PID ${launched.pid})` : ""}。`);
  }

  await waitForDevToolsPort(options.port);
  const { client } = await connect(options.port);
  try {
    console.log("正在页面初始化前注入性能补丁...");
    const status = await injectBeforeDocument(client, config, {
      reload: true,
      onConsole: options.verbose ? (line) => console.log(line) : null,
    });
    printStatus(status, options);
    console.log("注入完成。现在可以进入游戏；用 `npm run status` 查看实时状态。");
  } finally {
    client.close();
  }
}

async function commandAttach(options) {
  const config = buildConfig(options);
  const { client } = await connect(options.port);
  try {
    const reload = options.reload && !options.soft;
    if (!reload) {
      console.log("当前页面热注入：会立即限制 FPS，但已创建的交通 worker 不会重新包装。");
      console.log("若要对交通 worker 完整生效，请保存并退出到主菜单后使用 `attach --reload`。");
    }
    const status = await injectBeforeDocument(client, config, {
      reload,
      onConsole: options.verbose ? (line) => console.log(line) : null,
    });
    printStatus(status, options);
  } finally {
    client.close();
  }
}

async function commandStatus(options) {
  const { client } = await connect(options.port);
  try {
    const status = await readStatus(client);
    if (!status.version) throw new Error("optraffic is not installed in the current page.");
    printStatus(status, options);
  } finally {
    client.close();
  }
}

async function commandPreset(options, preset) {
  if (!PRESETS[preset]) throw new Error(`Unknown preset: ${preset}`);
  const { client } = await connect(options.port);
  try {
    printStatus(await applyPreset(client, preset), options);
  } finally {
    client.close();
  }
}

async function commandConfig(options) {
  const live = {};
  if (Number.isFinite(options.fps)) live.fpsCap = options.fps;
  if (Number.isFinite(options.pausedFps)) live.pausedFpsCap = options.pausedFps;
  if (Number.isFinite(options.hiddenFps)) live.hiddenFpsCap = options.hiddenFps;
  if (Number.isFinite(options.stride)) live.carFrameStride = options.stride;
  if (typeof options.adaptive === "boolean") live.adaptive = options.adaptive;
  if (typeof options.pauseSkip === "boolean") live.pauseSkip = options.pauseSkip;
  if (typeof options.lowRes === "boolean") live.resolutionOne = options.lowRes;
  if (typeof options.lowDetail === "boolean") live.lowDetail = options.lowDetail;
  if (typeof options.hideCars === "boolean") live.hideCars = options.hideCars;
  if (typeof options.backgroundFreeze === "boolean") live.backgroundFreeze = options.backgroundFreeze;
  if (typeof options.autoNormalSpeed === "boolean") live.autoNormalSpeed = options.autoNormalSpeed;
  if (typeof options.adaptiveDetail === "boolean") live.adaptiveDetail = options.adaptiveDetail;
  if (Number.isFinite(options.maxAutoDetail)) live.maxAutoDetailLevel = options.maxAutoDetail;
  if (options.lowDetail === true || options.hideCars === true || options.adaptiveDetail === true || options.lowRes === true) {
    live.renderToggles = true;
  }
  if (options.lowDetail === false && options.hideCars === false && options.adaptiveDetail === false && options.lowRes === false) {
    live.renderToggles = false;
  }
  if (Object.keys(live).length === 0) throw new Error("No live config values supplied.");

  const { client } = await connect(options.port);
  try {
    printStatus(await applyConfig(client, live), options);
  } finally {
    client.close();
  }
}

async function commandDisable(options) {
  const { client } = await connect(options.port);
  try {
    printStatus(await disableInjection(client), options);
  } finally {
    client.close();
  }
}

async function commandRestore(options) {
  const { client } = await connect(options.port);
  try {
    await clearResolutionOverride(client);
    printStatus(await disableInjection(client), options);
    console.log("已清除低分辨率标记。重启游戏后恢复原版渲染与未注入状态。");
  } finally {
    client.close();
  }
}

async function commandDoctor(options) {
  const exe = findTrafficityExecutable(options.exe);
  const portOpen = await isDevToolsPortAvailable(options.port);
  let targets = [];
  if (portOpen) {
    try {
      targets = await getTargets(options.port);
    } catch {}
  }
  const report = {
    exe,
    running: isTrafficityRunning(),
    port: options.port,
    portOpen,
    targets: targets.map((target) => ({ type: target.type, title: target.title, url: target.url })),
  };
  console.log(JSON.stringify(report, null, 2));
}

function printHelp() {
  console.log(`optraffic - Trafficity 运行时性能注入器

用法:
  node src/cli.js launch [选项]
  node src/cli.js attach [--reload] [选项]
  node src/cli.js status [--json]
  node src/cli.js preset <quality|balanced|performance|extreme>
  node src/cli.js config [--fps 60] [--stride 1] [--adaptive|--no-adaptive]
  node src/cli.js disable
  node src/cli.js restore
  node src/cli.js doctor

选项:
  --port <n>        DevTools 端口，默认 9223
  --exe <path>      Trafficity.exe 路径
  --preset <name>   quality / balanced / performance / extreme
  --fps <n>         页面与模拟帧率上限
  --paused-fps <n>  游戏暂停时的渲染帧率上限，默认 15
  --hidden-fps <n>  窗口隐藏时的渲染帧率上限，默认 5
  --stride <n>      交通 worker 帧步长，1 为不抽帧
  --low-res         启用游戏内置低分辨率渲染开关
  --low-detail      自动关闭阴影/限制 LOD
  --hide-cars       低细节模式下隐藏车辆（默认关闭）
  --no-background-freeze  窗口最小化时不冻结交通 worker
  --auto-normal-speed     帧率压力下自动从 2x 切到 1x
  --adaptive-detail       低帧时逐级降低细节
  --max-auto-detail <1-3> 自适应细节最高层级
  --verbose         输出游戏页面中的 optraffic 日志
`);
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  if (command === "launch") await commandLaunch(options);
  else if (command === "attach") await commandAttach(options);
  else if (command === "status") await commandStatus(options);
  else if (command === "preset") {
    const preset = options.presetName;
    if (!preset) throw new Error("preset command requires quality|balanced|performance");
    await commandPreset(options, preset);
  } else if (command === "config") await commandConfig(options);
  else if (command === "disable") await commandDisable(options);
  else if (command === "restore") await commandRestore(options);
  else if (command === "doctor") await commandDoctor(options);
  else throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`[optraffic] ${error.message}`);
  process.exitCode = 1;
});
