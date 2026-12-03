(() => {
  "use strict";
  if (window.top !== window) return;
  if (window.__optrafficOverlay?.version) return;

  const api = window.__optraffic;
  if (!api) return;

  const VERSION = "0.5.0";
  const STORAGE_KEY = "optraffic:settings:v2";
  const PRESETS = ["balanced", "performance", "extreme", "quality"];
  const SAFE_CONFIG = {
    renderToggles: false,
    lowDetail: false,
    hideCars: false,
    resolutionOne: false,
    adaptiveDetail: false,
  };

  const readStored = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return value && typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  };

  const stored = readStored();
  if (stored?.config && typeof stored.config === "object") {
    const saved = { ...stored.config };
    if (stored.renderOptIn !== true) Object.assign(saved, SAFE_CONFIG);
    try { api.setConfig(saved); } catch {}
  }

  let selectedPreset = stored?.preset || "balanced";
  let draft = null;
  let metricsEl = null;
  let metricsValue = null;
  let settingsRows = [];
  let noteEl = null;
  let noteTimer = null;

  const getStatus = () => api.status?.() ?? {};
  const getMetrics = () => api.metrics?.() ?? {
    fps: getStatus().fps ?? 0,
    mspt: getStatus().mspt ?? 0,
    memoryMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0,
  };

  const detectPreset = (status) => {
    if (status.fpsCap === 120 && status.adaptive === false) return "quality";
    if (status.fpsCap === 30) return "extreme";
    if (status.fpsCap === 45) return "performance";
    if (status.fpsCap === 60) return "balanced";
    return "custom";
  };

  const draftFromStatus = () => {
    const status = getStatus();
    selectedPreset = selectedPreset === "custom" ? "custom" : detectPreset(status);
    return {
      fpsCap: Number(status.fpsCap ?? 60),
      pausedFpsCap: Number(status.pausedFpsCap ?? 15),
      hiddenFpsCap: Number(status.hiddenFpsCap ?? 5),
      carFrameStride: Number(status.carFrameStride ?? 1),
      maxAutoDetailLevel: Number(status.maxAutoDetailLevel ?? 1),
      adaptive: status.adaptive !== false,
      pauseSkip: status.pauseSkip !== false,
      backgroundFreeze: status.backgroundFreeze !== false,
      autoNormalSpeed: status.autoNormalSpeed === true,
      adaptiveDetail: status.adaptiveDetail === true,
      lowDetail: status.lowDetail === true,
      hideCars: status.hideCars === true,
      resolutionOne: status.resolutionOne === true,
      renderToggles: status.renderToggles === true,
    };
  };

  const persist = () => {
    if (!draft) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 2,
        preset: selectedPreset,
        renderOptIn: draft.renderToggles === true,
        config: draft,
      }));
    } catch {}
  };

  const tickMarkup = (checked) => checked
    ? `<span class="settings-tick settings-tick--checked" aria-hidden="true"><svg class="settings-tick-icon settings-tick-icon--checked" viewBox="0 0 32 32" fill="none"><path d="M4 17l7 7L28 6" stroke="currentColor" stroke-width="3.2"/></svg></span>`
    : `<span class="settings-tick" aria-hidden="true"><svg class="settings-tick-icon" viewBox="0 0 32 32" fill="none"><path d="M4 4h24v24H4z" stroke="currentColor" stroke-width="2"/></svg></span>`;

  const makeRow = (label, control, checked = null, onClick = null) => {
    const row = document.createElement(onClick ? "button" : "div");
    if (onClick) row.type = "button";
    row.className = "main-menu-action-button save-browser-list-item";
    row.dataset.optrafficRow = "1";
    const main = document.createElement("div");
    main.className = "save-browser-list-item-main";
    const name = document.createElement("span");
    name.className = "save-browser-list-item-name";
    name.textContent = label;
    main.appendChild(name);
    if (checked !== null) {
      const mark = document.createElement("span");
      mark.innerHTML = tickMarkup(checked);
      main.appendChild(mark.firstElementChild);
    } else if (control) {
      main.appendChild(control);
    }
    row.appendChild(main);
    if (onClick) row.addEventListener("click", onClick);
    return row;
  };

  const makeStepper = (value, onChange, { min = 0, max = 999, step = 1, suffix = "" } = {}) => {
    const picker = document.createElement("div");
    picker.className = "settings-volume-picker";
    picker.setAttribute("role", "group");
    const minus = document.createElement("button");
    minus.type = "button";
    minus.className = "main-menu-action-button settings-inline-action settings-inline-action--tall settings-square-action";
    minus.textContent = "−";
    const output = document.createElement("span");
    output.className = "settings-volume-value";
    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = "main-menu-action-button settings-inline-action settings-inline-action--tall settings-square-action";
    plus.textContent = "+";
    const render = (next = value) => {
      value = Math.min(max, Math.max(min, Number(next) || min));
      output.textContent = `${value}${suffix}`;
    };
    minus.addEventListener("click", (event) => { event.stopPropagation(); render(value - step); onChange(value); });
    plus.addEventListener("click", (event) => { event.stopPropagation(); render(value + step); onChange(value); });
    render();
    picker.append(minus, output, plus);
    return { element: picker, render };
  };

  const makeChoice = (value, values, onChange) => {
    const picker = document.createElement("div");
    picker.className = "settings-language-picker";
    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "main-menu-action-button settings-inline-action settings-inline-action--tall settings-square-action";
    prev.textContent = "‹";
    const output = document.createElement("span");
    output.className = "settings-language-name";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "main-menu-action-button settings-inline-action settings-inline-action--tall settings-square-action";
    next.textContent = "›";
    let index = Math.max(0, values.indexOf(value));
    const render = (nextIndex = index) => {
      index = (nextIndex + values.length) % values.length;
      output.textContent = values[index];
    };
    prev.addEventListener("click", (event) => { event.stopPropagation(); render(index - 1); onChange(values[index]); });
    next.addEventListener("click", (event) => { event.stopPropagation(); render(index + 1); onChange(values[index]); });
    render();
    picker.append(prev, output, next);
    return { element: picker, render };
  };

  const controls = {};
  let sectionBuilt = false;

  const syncControls = () => {
    if (!draft) return;
    controls.preset?.render();
    controls.fpsCap?.render(draft.fpsCap);
    controls.pausedFps?.render(draft.pausedFpsCap);
    controls.hiddenFps?.render(draft.hiddenFpsCap);
    controls.stride?.render(draft.carFrameStride);
    controls.maxDetail?.render(draft.maxAutoDetailLevel);
    for (const key of ["adaptive", "pauseSkip", "backgroundFreeze", "autoNormalSpeed", "adaptiveDetail", "lowDetail", "hideCars", "resolutionOne"]) {
      const row = controls[key];
      if (!row) continue;
      const mark = row.querySelector(".settings-tick");
      if (mark) mark.outerHTML = tickMarkup(draft[key]);
    }
  };

  const setDraft = (key, value) => {
    draft[key] = value;
    if (key === "adaptiveDetail" || key === "lowDetail" || key === "hideCars" || key === "resolutionOne") {
      draft.renderToggles = Boolean(draft.adaptiveDetail || draft.lowDetail || draft.hideCars || draft.resolutionOne);
    }
    syncControls();
  };

  const toggleRow = (label, key) => {
    const row = makeRow(label, null, Boolean(draft[key]), () => setDraft(key, !draft[key]));
    controls[key] = row;
    return row;
  };

  const buildSettingsRows = () => {
    if (!draft) draft = draftFromStatus();
    const rows = [];
    const heading = document.createElement("div");
    heading.className = "main-menu-action-button save-browser-list-item";
    heading.dataset.optrafficRow = "1";
    heading.style.pointerEvents = "none";
    heading.innerHTML = '<div class="save-browser-list-item-main"><span class="save-browser-list-item-name">OPTRAFFIC 性能</span></div>';
    rows.push(heading);

    const preset = makeChoice(selectedPreset, PRESETS, (value) => {
      selectedPreset = value;
      api.setPreset(value);
      draft = draftFromStatus();
      syncControls();
    });
    controls.preset = preset;
    rows.push(makeRow("性能预设", preset.element));

    const numeric = (label, key, options) => {
      const control = makeStepper(draft[key], (value) => setDraft(key, value), options);
      controls[key] = control;
      rows.push(makeRow(label, control.element));
    };
    numeric("FPS 上限", "fpsCap", { min: 24, max: 240, step: 1 });
    numeric("暂停 FPS", "pausedFpsCap", { min: 1, max: 120, step: 1 });
    numeric("后台 FPS", "hiddenFpsCap", { min: 1, max: 30, step: 1 });
    numeric("交通步长", "carFrameStride", { min: 1, max: 8, step: 1 });
    numeric("最高自动细节", "maxAutoDetailLevel", { min: 1, max: 3, step: 1 });

    rows.push(toggleRow("自适应交通抽帧", "adaptive"));
    rows.push(toggleRow("暂停跳过", "pauseSkip"));
    rows.push(toggleRow("后台冻结", "backgroundFreeze"));
    rows.push(toggleRow("低帧自动 1×", "autoNormalSpeed"));
    rows.push(toggleRow("自适应细节（实验）", "adaptiveDetail"));
    rows.push(toggleRow("低细节渲染（实验）", "lowDetail"));
    rows.push(toggleRow("隐藏车辆（实验）", "hideCars"));
    rows.push(toggleRow("低分辨率（实验）", "resolutionOne"));

    const note = document.createElement("div");
    note.className = "main-menu-action-button save-browser-list-item";
    note.dataset.optrafficRow = "1";
    note.style.pointerEvents = "none";
    note.innerHTML = '<div class="save-browser-list-item-main"><span class="save-browser-list-item-name" style="opacity:.68;font-size:.82em">实验渲染项默认关闭，出现异常请点“安全恢复”</span></div>';
    rows.push(note);

    const save = document.createElement("button");
    save.type = "button";
    save.className = "main-menu-action-button save-browser-primary-button";
    save.dataset.optrafficRow = "1";
    save.textContent = "保存并应用";
    save.addEventListener("click", () => {
      draft.renderToggles = Boolean(draft.adaptiveDetail || draft.lowDetail || draft.hideCars || draft.resolutionOne);
      api.setConfig(draft);
      persist();
      if (noteEl) {
        noteEl.textContent = "已保存并应用";
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => { noteEl.textContent = "实验渲染项默认关闭，出现异常请点“安全恢复”"; }, 1600);
      }
    });
    rows.push(save);

    const safe = document.createElement("button");
    safe.type = "button";
    safe.className = "main-menu-action-button settings-inline-action settings-inline-action--tall";
    safe.dataset.optrafficRow = "1";
    safe.textContent = "安全恢复";
    safe.style.marginTop = "6px";
    safe.addEventListener("click", () => {
      selectedPreset = "balanced";
      api.setPreset("balanced");
      api.setConfig({ ...SAFE_CONFIG, fpsCap: 60, pausedFpsCap: 15, hiddenFpsCap: 5, carFrameStride: 1, maxAutoDetailLevel: 1, adaptive: true, pauseSkip: true, backgroundFreeze: true, autoNormalSpeed: true });
      draft = draftFromStatus();
      persist();
      syncControls();
    });
    rows.push(safe);

    noteEl = note.querySelector(".save-browser-list-item-name");
    settingsRows = rows;
    return rows;
  };

  const ensureSettingsRows = () => {
    const list = document.querySelector(".settings-panel .save-browser-list.settings-list")
      ?? document.querySelector(".settings-panel .save-browser-list");
    if (!list) return false;
    if (list.querySelector("[data-optraffic-row]")) {
      if (!draft) draft = draftFromStatus();
      return true;
    }
    if (!draft) draft = draftFromStatus();
    for (const row of buildSettingsRows()) list.appendChild(row);
    sectionBuilt = true;
    return true;
  };

  const flashSettings = () => {
    if (!settingsRows.length) return;
    const first = settingsRows[0];
    first.scrollIntoView({ block: "center", behavior: "smooth" });
    first.animate?.(
      [{ outline: "2px solid transparent" }, { outline: "2px solid currentColor" }, { outline: "2px solid transparent" }],
      { duration: 900, iterations: 1 },
    );
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const openSettings = async () => {
    if (document.querySelector(".settings-panel")) {
      ensureSettingsRows();
      flashSettings();
      return;
    }
    if (!document.querySelector(".game-menu-overlay-root")) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      await wait(250);
    }
    const button = [...document.querySelectorAll(".game-menu-overlay-root button")]
      .find((item) => /^(设置|Settings)$/i.test(item.innerText.trim()));
    if (button) {
      button.click();
      await wait(500);
      ensureSettingsRows();
      flashSettings();
    }
  };

  const ensureMetrics = () => {
    if (!metricsEl) {
      metricsEl = document.createElement("div");
      metricsEl.className = "top-pack-progress-inner top-right-money-display";
      metricsEl.dataset.optrafficMetrics = "1";
      metricsEl.setAttribute("role", "button");
      metricsEl.tabIndex = 0;
      metricsEl.title = "打开 OPTRAFFIC 性能设置";
      metricsEl.style.cursor = "pointer";
      metricsEl.style.userSelect = "none";
      metricsEl.style.whiteSpace = "nowrap";
      metricsValue = document.createElement("span");
      metricsValue.className = "tabular-digits";
      metricsEl.appendChild(metricsValue);
      metricsEl.addEventListener("click", openSettings);
      metricsEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openSettings();
        }
      });
    }
    const row = document.querySelector(".top-pack-progress-center-row");
    if (row && !row.querySelector("[data-optraffic-metrics]")) {
      row.insertBefore(metricsEl, row.firstChild);
    }
    if (row && metricsEl && metricsEl.parentElement !== row) {
      row.insertBefore(metricsEl, row.firstChild);
    }
  };

  const updateMetrics = () => {
    const metrics = getMetrics();
    const fps = Math.round(Number(metrics.fps) || 0);
    const msptValue = Number(metrics.mspt);
    const mspt = Number.isFinite(msptValue) && msptValue > 0 ? msptValue.toFixed(1) : "--";
    const memory = Math.round(Number(metrics.memoryMB) || 0);
    if (metricsValue) metricsValue.textContent = `FPS ${fps}  ·  MSPT ${mspt}  ·  MEM ${memory} MB`;
  };

  const ensureAll = () => {
    ensureMetrics();
    ensureSettingsRows();
    updateMetrics();
  };

  const timer = setInterval(ensureAll, 700);
  const onKeyDown = (event) => {
    if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "o") {
      event.preventDefault();
      event.stopImmediatePropagation();
      openSettings();
    }
  };
  window.addEventListener("keydown", onKeyDown, true);
  ensureAll();

  window.__optrafficOverlay = {
    version: VERSION,
    openSettings,
    ensure: ensureAll,
    destroy() {
      clearInterval(timer);
      clearTimeout(noteTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      metricsEl?.remove();
      for (const row of settingsRows) row.remove();
      metricsEl = null;
      metricsValue = null;
      settingsRows = [];
      delete window.__optrafficOverlay;
    },
  };
})();
