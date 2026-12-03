(() => {
  "use strict";
  if (window.top !== window) return;
  if (window.__optrafficOverlay?.version) return;

  const api = window.__optraffic;
  if (!api) {
    console.warn("[optraffic] overlay waiting for injected API");
    return;
  }

  const STORAGE_KEY = "optraffic:settings:v2";
  const VERSION = "0.4.0";
  const SAFE_RENDER_SETTINGS = {
    renderToggles: false,
    lowDetail: false,
    hideCars: false,
    resolutionOne: false,
    adaptiveDetail: false,
  };

  const readStored = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!parsed || typeof parsed !== "object") return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const stored = readStored();
  let selectedPreset = stored?.preset || "balanced";
  let hudVisible = stored?.hudVisible !== false;

  if (stored?.config && typeof stored.config === "object") {
    const savedConfig = { ...stored.config };
    const renderOptIn = stored.renderOptIn === true;
    if (!renderOptIn) Object.assign(savedConfig, SAFE_RENDER_SETTINGS);
    try {
      api.setConfig(savedConfig);
    } catch (error) {
      console.warn("[optraffic] saved settings rejected", error);
    }
  }

  const host = document.createElement("div");
  host.id = "optraffic-ui-root";
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.zIndex = "2147483000";
  host.style.pointerEvents = "none";
  host.style.display = hudVisible ? "block" : "none";

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      .oa-wrap {
        position: fixed;
        left: 12px;
        bottom: 12px;
        z-index: 2147483000;
        color: #eaf1f8;
        font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif;
        font-size: 12px;
        pointer-events: none;
        color-scheme: dark;
      }
      .oa-hud {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 34px;
        padding: 0 7px 0 10px;
        border: 1px solid rgba(139, 162, 184, 0.42);
        border-radius: 9px;
        background: rgba(10, 14, 19, 0.9);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
        backdrop-filter: blur(12px);
        user-select: none;
      }
      .oa-brand {
        border: 0;
        background: transparent;
        color: #9be36d;
        padding: 0;
        font: 700 11px/1 "Segoe UI", sans-serif;
        letter-spacing: 0.08em;
        cursor: pointer;
      }
      .oa-brand:hover { color: #b9f694; }
      .oa-metric {
        color: #c9d6e2;
        font: 600 11px/1 Consolas, monospace;
        white-space: nowrap;
      }
      .oa-metric strong { color: #f5f8fb; font-weight: 700; }
      .oa-sep { color: #46515f; }
      .oa-open {
        width: 24px;
        height: 24px;
        border: 1px solid rgba(139, 162, 184, 0.34);
        border-radius: 6px;
        background: rgba(29, 38, 49, 0.9);
        color: #9fb0c0;
        cursor: pointer;
        line-height: 1;
      }
      .oa-open:hover { color: #fff; border-color: #7d8da0; }
      .oa-panel {
        pointer-events: auto;
        width: 372px;
        max-height: 72vh;
        overflow: auto;
        margin-bottom: 8px;
        border: 1px solid rgba(139, 162, 184, 0.42);
        border-radius: 13px;
        background: rgba(12, 17, 23, 0.97);
        box-shadow: 0 18px 56px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(16px);
        padding: 14px;
      }
      .oa-hidden { display: none !important; }
      .oa-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        margin-bottom: 12px;
      }
      .oa-title { font-size: 15px; font-weight: 700; letter-spacing: 0.02em; }
      .oa-sub { color: #8395a8; font-size: 10px; margin-top: 3px; }
      .oa-close {
        width: 28px;
        height: 28px;
        border: 1px solid #33404e;
        border-radius: 7px;
        background: #1b2430;
        color: #c1ccd7;
        cursor: pointer;
      }
      .oa-stats {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 7px;
        margin-bottom: 13px;
      }
      .oa-stat {
        border: 1px solid #283441;
        border-radius: 8px;
        background: #111820;
        padding: 8px;
      }
      .oa-stat-label {
        color: #8193a5;
        font-size: 9px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }
      .oa-stat-value {
        margin-top: 4px;
        color: #f1f6fb;
        font: 700 15px/1 Consolas, monospace;
      }
      .oa-section {
        border-top: 1px solid #26313e;
        padding-top: 12px;
        margin-top: 12px;
      }
      .oa-section-title { color: #aebdca; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 9px; }
      .oa-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9px 10px; }
      .oa-field label { display: block; color: #8fa2b5; font-size: 10px; margin-bottom: 5px; }
      .oa-field input[type="number"],
      .oa-field select {
        width: 100%;
        height: 30px;
        border: 1px solid #344352;
        border-radius: 7px;
        background: #111820;
        color: #eaf1f8;
        padding: 0 8px;
        font: 12px "Segoe UI", sans-serif;
        outline: none;
      }
      .oa-field input[type="number"]:focus,
      .oa-field select:focus { border-color: #9be36d; }
      .oa-check {
        display: flex;
        align-items: center;
        gap: 7px;
        min-height: 28px;
        color: #dbe5ee;
        cursor: pointer;
        user-select: none;
      }
      .oa-check input { accent-color: #9be36d; width: 14px; height: 14px; margin: 0; }
      .oa-warning {
        margin-top: 10px;
        padding: 8px 9px;
        border: 1px solid rgba(255, 200, 87, 0.3);
        border-radius: 8px;
        background: rgba(255, 200, 87, 0.07);
        color: #e8cb8a;
        font-size: 10px;
        line-height: 1.45;
      }
      .oa-actions { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 14px; }
      .oa-button {
        height: 34px;
        border: 1px solid #344352;
        border-radius: 8px;
        background: #1b2430;
        color: #dbe5ee;
        cursor: pointer;
        font: 600 11px "Segoe UI", sans-serif;
      }
      .oa-button:hover { border-color: #6d7e90; background: #222e3b; }
      .oa-button.primary { border-color: #9be36d; background: #9be36d; color: #14200d; }
      .oa-button.primary:hover { background: #b4ef8e; }
      .oa-button.ghost { color: #f0a2a2; }
      .oa-foot { color: #68798b; font-size: 9px; margin-top: 10px; line-height: 1.4; }
    </style>
    <div class="oa-wrap">
      <div class="oa-panel oa-hidden" id="panel">
        <div class="oa-header">
          <div>
            <div class="oa-title">OPTRAFFIC</div>
            <div class="oa-sub">实时性能与游戏内参数 · Ctrl+Shift+O</div>
          </div>
          <button class="oa-close" id="close" title="关闭">×</button>
        </div>

        <div class="oa-stats">
          <div class="oa-stat"><div class="oa-stat-label">FPS</div><div class="oa-stat-value" id="sFps">--</div></div>
          <div class="oa-stat"><div class="oa-stat-label">MSPT</div><div class="oa-stat-value" id="sMspt">--</div></div>
          <div class="oa-stat"><div class="oa-stat-label">MEM</div><div class="oa-stat-value" id="sMem">--</div></div>
          <div class="oa-stat"><div class="oa-stat-label">FRAME</div><div class="oa-stat-value" id="sFrame">--</div></div>
          <div class="oa-stat"><div class="oa-stat-label">WORKERS</div><div class="oa-stat-value" id="sWorkers">--</div></div>
          <div class="oa-stat"><div class="oa-stat-label">STRIDE</div><div class="oa-stat-value" id="sStride">--</div></div>
        </div>

        <div class="oa-section">
          <div class="oa-section-title">性能参数</div>
          <div class="oa-grid">
            <div class="oa-field"><label>预设</label><select id="preset"><option value="balanced">balanced</option><option value="performance">performance</option><option value="extreme">extreme</option><option value="quality">quality</option><option value="custom">custom</option></select></div>
            <div class="oa-field"><label>交通步长</label><input id="stride" type="number" min="1" max="8" step="1"></div>
            <div class="oa-field"><label>FPS 上限</label><input id="fpsCap" type="number" min="24" max="240" step="1"></div>
            <div class="oa-field"><label>暂停 FPS</label><input id="pausedFps" type="number" min="1" max="120" step="1"></div>
            <div class="oa-field"><label>后台 FPS</label><input id="hiddenFps" type="number" min="1" max="30" step="1"></div>
            <div class="oa-field"><label>最高自动细节</label><input id="maxDetail" type="number" min="1" max="3" step="1"></div>
          </div>
          <div class="oa-grid" style="margin-top:10px">
            <label class="oa-check"><input id="adaptive" type="checkbox">自适应抽帧</label>
            <label class="oa-check"><input id="pauseSkip" type="checkbox">暂停跳过</label>
            <label class="oa-check"><input id="freeze" type="checkbox">后台冻结</label>
            <label class="oa-check"><input id="autoSpeed" type="checkbox">低帧自动 1×</label>
          </div>
        </div>

        <div class="oa-section">
          <div class="oa-section-title">实验性渲染选项</div>
          <div class="oa-grid">
            <label class="oa-check"><input id="adaptiveDetail" type="checkbox">自适应细节</label>
            <label class="oa-check"><input id="lowDetail" type="checkbox">低细节</label>
            <label class="oa-check"><input id="hideCars" type="checkbox">隐藏车辆</label>
            <label class="oa-check"><input id="lowRes" type="checkbox">低分辨率</label>
          </div>
          <div class="oa-warning">这些选项会调用游戏调试渲染开关，可能与当前场景冲突。默认关闭；出现画面异常请点“安全恢复”。</div>
        </div>

        <div class="oa-actions">
          <button class="oa-button primary" id="save">保存并应用</button>
          <button class="oa-button" id="safe">安全恢复</button>
          <button class="oa-button ghost" id="hideHud">隐藏 HUD</button>
        </div>
        <div class="oa-foot">保存位置：localStorage · MSPT 为主线程每帧处理耗时 · 内存为 renderer JS 堆</div>
      </div>

      <div class="oa-hud">
        <button class="oa-brand" id="open" title="打开 OPTRAFFIC 设置">OPTRAFFIC</button>
        <span class="oa-metric"><strong id="hudFps">--</strong> FPS</span>
        <span class="oa-sep">·</span>
        <span class="oa-metric"><strong id="hudMspt">--</strong> mspt</span>
        <span class="oa-sep">·</span>
        <span class="oa-metric"><strong id="hudMem">--</strong> MB</span>
        <button class="oa-open" id="gear" title="设置">⚙</button>
      </div>
    </div>
  `;

  const mountHost = () => {
    if (document.documentElement) {
      document.documentElement.appendChild(host);
      return;
    }
    setTimeout(mountHost, 50);
  };
  mountHost();

  const $ = (id) => shadow.getElementById(id);
  const panel = $("panel");
  const els = {
    preset: $("preset"), stride: $("stride"), fpsCap: $("fpsCap"), pausedFps: $("pausedFps"),
    hiddenFps: $("hiddenFps"), maxDetail: $("maxDetail"), adaptive: $("adaptive"),
    pauseSkip: $("pauseSkip"), freeze: $("freeze"), autoSpeed: $("autoSpeed"),
    adaptiveDetail: $("adaptiveDetail"), lowDetail: $("lowDetail"), hideCars: $("hideCars"),
    lowRes: $("lowRes"),
    hudFps: $("hudFps"), hudMspt: $("hudMspt"), hudMem: $("hudMem"),
    sFps: $("sFps"), sMspt: $("sMspt"), sMem: $("sMem"), sFrame: $("sFrame"),
    sWorkers: $("sWorkers"), sStride: $("sStride"),
  };

  const formatMemory = (metrics) => `${Math.round(metrics.memoryMB || 0)}`;
  const getStatus = () => api.status?.() ?? {};
  const getMetrics = () => {
    if (typeof api.metrics === "function") return api.metrics();
    const memory = performance.memory;
    const fallbackStatus = api.status?.() ?? {};
    return {
      fps: fallbackStatus.fps || 0,
      frameGapMs: fallbackStatus.frameGapMs || 0,
      mspt: fallbackStatus.mspt || 0,
      memoryMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : 0,
      workers: Object.values(fallbackStatus.workers ?? {}).reduce((sum, value) => sum + Number(value || 0), 0),
      carFrameStride: fallbackStatus.carFrameStride || 0,
    };
  };

  const updateMetrics = () => {
    const metrics = getMetrics();
    const fps = Number(metrics.fps || 0).toFixed(0);
    const msptValue = Number(metrics.mspt);
    const mspt = Number.isFinite(msptValue) && msptValue > 0 ? msptValue.toFixed(1) : "--";
    const memory = formatMemory(metrics);
    els.hudFps.textContent = fps;
    els.hudMspt.textContent = mspt;
    els.hudMem.textContent = memory;
    els.sFps.textContent = fps;
    els.sMspt.textContent = mspt;
    els.sMem.textContent = `${memory} MB`;
    els.sFrame.textContent = `${Number(metrics.frameGapMs || 0).toFixed(1)} ms`;
    els.sWorkers.textContent = String(metrics.workers ?? 0);
    els.sStride.textContent = String(metrics.carFrameStride ?? 0);
  };

  const detectPreset = (status) => {
    if (status.fpsCap === 120 && status.adaptive === false) return "quality";
    if (status.fpsCap === 30) return "extreme";
    if (status.fpsCap === 45) return "performance";
    if (status.fpsCap === 60 && (status.carFrameStride ?? 1) === 1) return "balanced";
    return "custom";
  };

  const syncForm = () => {
    const status = getStatus();
    selectedPreset = selectedPreset === "custom" ? "custom" : detectPreset(status);
    els.preset.value = selectedPreset;
    els.stride.value = status.carFrameStride ?? 1;
    els.fpsCap.value = status.fpsCap ?? 60;
    els.pausedFps.value = status.pausedFpsCap ?? 15;
    els.hiddenFps.value = status.hiddenFpsCap ?? 5;
    els.maxDetail.value = status.maxAutoDetailLevel ?? 1;
    els.adaptive.checked = status.adaptive !== false;
    els.pauseSkip.checked = status.pauseSkip !== false;
    els.freeze.checked = status.backgroundFreeze !== false;
    els.autoSpeed.checked = status.autoNormalSpeed === true;
    els.adaptiveDetail.checked = status.adaptiveDetail === true;
    els.lowDetail.checked = status.lowDetail === true;
    els.hideCars.checked = status.hideCars === true;
    els.lowRes.checked = status.resolutionOne === true;
    updateMetrics();
  };

  const readForm = () => ({
    fpsCap: Number(els.fpsCap.value),
    pausedFpsCap: Number(els.pausedFps.value),
    hiddenFpsCap: Number(els.hiddenFps.value),
    carFrameStride: Number(els.stride.value),
    maxAutoDetailLevel: Number(els.maxDetail.value),
    adaptive: els.adaptive.checked,
    pauseSkip: els.pauseSkip.checked,
    backgroundFreeze: els.freeze.checked,
    autoNormalSpeed: els.autoSpeed.checked,
    adaptiveDetail: els.adaptiveDetail.checked,
    lowDetail: els.lowDetail.checked,
    hideCars: els.hideCars.checked,
    resolutionOne: els.lowRes.checked,
    renderToggles: els.adaptiveDetail.checked || els.lowDetail.checked || els.hideCars.checked || els.lowRes.checked,
  });

  const persist = (config, presetName) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 2,
        preset: presetName,
        hudVisible,
        renderOptIn: config.renderToggles === true,
        config,
      }));
    } catch (error) {
      console.warn("[optraffic] save settings failed", error);
    }
  };

  const save = () => {
    const config = readForm();
    api.setConfig(config);
    selectedPreset = els.preset.value;
    persist(config, selectedPreset);
    syncForm();
  };

  const safeReset = () => {
    selectedPreset = "balanced";
    api.setPreset("balanced");
    const config = {
      ...SAFE_RENDER_SETTINGS,
      fpsCap: 60,
      pausedFpsCap: 15,
      hiddenFpsCap: 5,
      carFrameStride: 1,
      maxAutoDetailLevel: 1,
      adaptive: true,
      pauseSkip: true,
      backgroundFreeze: true,
      autoNormalSpeed: false,
    };
    api.setConfig(config);
    persist(config, selectedPreset);
    syncForm();
  };

  const open = () => {
    host.style.display = "block";
    hudVisible = true;
    panel.classList.remove("oa-hidden");
    syncForm();
  };

  const close = () => panel.classList.add("oa-hidden");

  const hideHud = () => {
    hudVisible = false;
    host.style.display = "none";
    persist(readForm(), selectedPreset);
  };

  $("open").addEventListener("click", open);
  $("gear").addEventListener("click", open);
  $("close").addEventListener("click", close);
  $("save").addEventListener("click", save);
  $("safe").addEventListener("click", safeReset);
  $("hideHud").addEventListener("click", hideHud);
  els.preset.addEventListener("change", () => {
    selectedPreset = els.preset.value;
    api.setPreset(selectedPreset);
    syncForm();
  });

  for (const type of ["mousedown", "mouseup", "click", "dblclick", "pointerdown", "pointerup", "wheel", "contextmenu", "keydown", "keyup"]) {
    host.addEventListener(type, (event) => event.stopPropagation(), true);
  }

  const onKeyDown = (event) => {
    if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "o") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (panel.classList.contains("oa-hidden")) open();
      else close();
    } else if (event.key === "Escape" && !panel.classList.contains("oa-hidden")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
  };
  window.addEventListener("keydown", onKeyDown, true);

  const timer = setInterval(updateMetrics, 500);
  updateMetrics();

  window.__optrafficOverlay = {
    version: VERSION,
    host,
    shadow,
    open,
    close,
    save,
    reset: safeReset,
    destroy() {
      clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown, true);
      host.remove();
      delete window.__optrafficOverlay;
    },
  };
})();
