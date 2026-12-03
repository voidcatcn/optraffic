(() => {
  "use strict";

  if (window.top !== window) return;
  if (window.__optraffic?.version) {
    window.__optraffic.setConfig(window.__OPTRAFFIC_BOOTSTRAP__ ?? {});
    return;
  }

  const defaults = {
    fpsCap: 60,
    adaptive: true,
    pauseSkip: true,
    carFrameStride: 1,
    maxCarFrameStride: 3,
    workerStartupGuardMs: 2000,
    backgroundFreeze: true,
    pausedFpsCap: 15,
    hiddenFpsCap: 5,
    autoNormalSpeed: false,
    lowDetail: false,
    hideCars: false,
    lowFpsThreshold: 50,
    recoveryFpsThreshold: 57,
    resolutionOne: false,
    log: true,
  };

  const config = { ...defaults, ...(window.__OPTRAFFIC_BOOTSTRAP__ ?? {}) };
  const NativeWorker = window.Worker;
  const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
  const nativeCancelAnimationFrame = window.cancelAnimationFrame.bind(window);
  const workerEntries = [];
  const tuneEvents = [];
  let nativeRafId = 0;
  let nextRafId = 1;
  let scheduled = false;
  let lastDispatchedAt = 0;
  let badWindows = 0;
  let goodWindows = 0;
  let currentFps = 0;
  let currentFrameGapMs = 0;
  let disposed = false;
  let lastWorkerCreatedAt = 0;
  let lastWorkerModeKey = "";
  let detailPanelProbeAt = 0;
  let detailPanelOpenedByUs = false;
  const detailToggledLabels = new Set();
  const rafCallbacks = new Map();
  const frameTimes = [];

  const log = (...args) => {
    if (config.log) console.info("[optraffic]", ...args);
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const isLoading = () =>
    Boolean(document.querySelector(".loading-save-overlay, .world-loading-overlay"));

  const isGamePaused = () => {
    const controls = document.querySelector(".top-right-pause-control");
    if (!controls) return false;
    const first = controls.querySelector("button");
    return Boolean(first?.className.includes("selected"));
  };

  const effectiveFpsCap = () => {
    if (document.hidden) return Math.min(config.fpsCap, config.hiddenFpsCap);
    if (isLoading()) return config.fpsCap;
    if (isGamePaused()) return Math.min(config.fpsCap, config.pausedFpsCap);
    return config.fpsCap;
  };

  const effectiveWorkerConfig = () => {
    const holdUntilReady = isLoading()
      || performance.now() - lastWorkerCreatedAt < config.workerStartupGuardMs;
    return holdUntilReady
      ? { pauseSkip: false, carFrameStride: 1, freeze: false }
      : {
          pauseSkip: config.pauseSkip,
          carFrameStride: config.carFrameStride,
          freeze: config.backgroundFreeze && document.hidden,
        };
  };

  const pushTuneEvent = (event) => {
    tuneEvents.push({ at: new Date().toISOString(), ...event });
    if (tuneEvents.length > 30) tuneEvents.shift();
  };

  const recordFrame = (timestamp) => {
    frameTimes.push(timestamp);
    const cutoff = timestamp - 1500;
    while (frameTimes.length > 1 && frameTimes[0] < cutoff) frameTimes.shift();
    if (frameTimes.length > 1) {
      const first = frameTimes[0];
      const last = frameTimes[frameTimes.length - 1];
      currentFps = ((frameTimes.length - 1) * 1000) / Math.max(1, last - first);
      currentFrameGapMs = (last - first) / (frameTimes.length - 1);
    }
  };

  const scheduleNativeRaf = () => {
    if (scheduled || disposed) return;
    scheduled = true;
    nativeRafId = nativeRequestAnimationFrame(runRaf);
  };

  const runRaf = (timestamp) => {
    scheduled = false;
    const interval = 1000 / clamp(effectiveFpsCap() || 60, 1, 240);
    if (lastDispatchedAt === 0 || timestamp - lastDispatchedAt >= interval - 0.25) {
      lastDispatchedAt = timestamp;
      recordFrame(timestamp);
      const batch = Array.from(rafCallbacks.values());
      rafCallbacks.clear();
      for (const callback of batch) {
        try {
          callback(timestamp);
        } catch (error) {
          setTimeout(() => {
            throw error;
          }, 0);
        }
      }
    }
    if (rafCallbacks.size > 0) scheduleNativeRaf();
  };

  window.requestAnimationFrame = (callback) => {
    if (typeof callback !== "function") {
      throw new TypeError("requestAnimationFrame callback must be a function");
    }
    const id = nextRafId++;
    rafCallbacks.set(id, callback);
    scheduleNativeRaf();
    return id;
  };

  window.cancelAnimationFrame = (id) => {
    rafCallbacks.delete(id);
  };

  const workerBootstrap = (workerConfig) => {
    const NativeWorkerGlobalAddEventListener = self.addEventListener.bind(self);
    const nativePostMessage = self.postMessage.bind(self);
    const configState = {
      pauseSkip: workerConfig.pauseSkip !== false,
      carFrameStride: Math.max(1, Number(workerConfig.carFrameStride) || 1),
      freeze: workerConfig.freeze === true,
    };
    let pauseState = null;
    let frameCounter = null;
    const skippedEvents = new WeakSet();

    const isSharedInt32Source = (value) =>
      value instanceof Int32Array
      || value instanceof ArrayBuffer
      || (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer);

    const toInt32View = (value) => {
      if (value instanceof Int32Array) return value;
      return new Int32Array(value);
    };

    self.__optrafficWorkerStatus = () => ({
      pauseState: Boolean(pauseState),
      frameCounter: Boolean(frameCounter),
      pauseSkip: configState.pauseSkip,
      carFrameStride: configState.carFrameStride,
      freeze: configState.freeze,
      pauseValue: pauseState ? Atomics.load(pauseState, 0) : null,
      shouldSkip: shouldSkipFrame(),
    });

    const applyConfig = (next) => {
      if (!next || typeof next !== "object") return;
      if (typeof next.pauseSkip === "boolean") configState.pauseSkip = next.pauseSkip;
      if (typeof next.freeze === "boolean") configState.freeze = next.freeze;
      if (Number.isFinite(next.carFrameStride)) {
        configState.carFrameStride = Math.max(1, Math.floor(next.carFrameStride));
      }
    };

    const shouldSkipFrame = () => {
      if (configState.freeze) return true;
      if (configState.pauseSkip && pauseState) {
        try {
          if (Atomics.load(pauseState, 0) === 1) return true;
        } catch {}
      }
      if (configState.carFrameStride > 1 && frameCounter) {
        try {
          const frame = Atomics.load(frameCounter, 0);
          return frame % configState.carFrameStride !== 0;
        } catch {}
      }
      return false;
    };

    self.addEventListener = function (type, listener, options) {
      if (type !== "message" || typeof listener !== "function") {
        return NativeWorkerGlobalAddEventListener(type, listener, options);
      }

      const wrapped = function (event) {
        const data = event.data;

        if (data && typeof data === "object" && data.__optraffic === true) {
          if (data.type === "config") applyConfig(data.config);
          if (typeof event.stopImmediatePropagation === "function") {
            event.stopImmediatePropagation();
          }
          return;
        }

        if (data && typeof data === "object") {
          if (isSharedInt32Source(data.pauseStateBuffer)) {
            pauseState = toInt32View(data.pauseStateBuffer);
          }
          if (isSharedInt32Source(data.frameCounterBuffer)) {
            frameCounter = toInt32View(data.frameCounterBuffer);
          }
        }

        if (data === "frame" && shouldSkipFrame()) {
          if (!skippedEvents.has(event)) {
            skippedEvents.add(event);
            nativePostMessage("done");
          }
          return;
        }

        return listener.call(self, event);
      };

      return NativeWorkerGlobalAddEventListener(type, wrapped, options);
    };

    importScripts(workerConfig.scriptUrl);
  };

  const workerConfigPayload = (scriptUrl) => ({
    ...effectiveWorkerConfig(),
    scriptUrl,
  });

  const sendWorkerConfig = (entry) => {
    try {
      entry.worker.postMessage({
        __optraffic: true,
        type: "config",
        config: effectiveWorkerConfig(),
      });
    } catch (error) {
      log("worker config failed", error?.message ?? String(error));
    }
  };

  const classifyWorker = (url) => {
    const value = String(url);
    if (/car-worker(?:\.[^/?#]+)?\.js(?:[?#]|$)/i.test(value)) return "car-worker";
    return null;
  };

  if (config.resolutionOne) {
    try {
      localStorage.setItem("framePerfResolutionOne", "1");
    } catch {}
  }

  function OptrafficWorker(url, options) {
    const kind = classifyWorker(url);
    const type = options?.type ?? "classic";
    if (!kind || type !== "classic") return new NativeWorker(url, options);

    const scriptUrl = new URL(String(url), location.href).href;
    const bootstrap = `(${workerBootstrap.toString()})(${JSON.stringify(workerConfigPayload(scriptUrl))});`;
    const blobUrl = URL.createObjectURL(new Blob([bootstrap], { type: "text/javascript" }));
    const worker = new NativeWorker(blobUrl, options);
    URL.revokeObjectURL(blobUrl);

    lastWorkerCreatedAt = performance.now();
    lastWorkerModeKey = "";
    const entry = { worker, kind };
    workerEntries.push(entry);
    sendWorkerConfig(entry);

    const nativeTerminate = worker.terminate.bind(worker);
    worker.terminate = () => {
      const index = workerEntries.indexOf(entry);
      if (index >= 0) workerEntries.splice(index, 1);
      return nativeTerminate();
    };

    log(`${kind} wrapped`);
    return worker;
  }

  OptrafficWorker.prototype = NativeWorker.prototype;
  Object.setPrototypeOf(OptrafficWorker, NativeWorker);
  window.Worker = OptrafficWorker;

  const workerKinds = () => {
    const result = {};
    for (const entry of workerEntries) result[entry.kind] = (result[entry.kind] ?? 0) + 1;
    return result;
  };

  const applyConfig = (next = {}) => {
    if (next.fpsCap !== undefined) config.fpsCap = clamp(Number(next.fpsCap) || 60, 24, 240);
    if (typeof next.adaptive === "boolean") config.adaptive = next.adaptive;
    if (typeof next.pauseSkip === "boolean") config.pauseSkip = next.pauseSkip;
    if (typeof next.backgroundFreeze === "boolean") config.backgroundFreeze = next.backgroundFreeze;
    if (Number.isFinite(next.pausedFpsCap)) config.pausedFpsCap = clamp(next.pausedFpsCap, 1, 120);
    if (Number.isFinite(next.hiddenFpsCap)) config.hiddenFpsCap = clamp(next.hiddenFpsCap, 1, 30);
    if (typeof next.autoNormalSpeed === "boolean") config.autoNormalSpeed = next.autoNormalSpeed;
    if (typeof next.lowDetail === "boolean") config.lowDetail = next.lowDetail;
    if (typeof next.hideCars === "boolean") config.hideCars = next.hideCars;
    if (Number.isFinite(next.carFrameStride)) {
      config.carFrameStride = clamp(Math.floor(next.carFrameStride), 1, config.maxCarFrameStride);
    }
    if (Number.isFinite(next.maxCarFrameStride)) {
      config.maxCarFrameStride = clamp(Math.floor(next.maxCarFrameStride), 1, 8);
    }
    if (next.resolutionOne !== undefined) {
      config.resolutionOne = Boolean(next.resolutionOne);
      try {
        if (config.resolutionOne) localStorage.setItem("framePerfResolutionOne", "1");
        else localStorage.removeItem("framePerfResolutionOne");
      } catch {}
    }
    badWindows = 0;
    goodWindows = 0;
    lastWorkerModeKey = "";
    for (const entry of workerEntries) sendWorkerConfig(entry);
  };

  const status = () => ({
    version: "0.2.0",
    fps: Number(currentFps.toFixed(1)),
    frameGapMs: Number(currentFrameGapMs.toFixed(2)),
    fpsCap: config.fpsCap,
    effectiveFpsCap: effectiveFpsCap(),
    paused: isGamePaused(),
    adaptive: config.adaptive,
    pauseSkip: config.pauseSkip,
    carFrameStride: config.carFrameStride,
    effectiveWorkerMode: effectiveWorkerConfig(),
    loading: isLoading(),
    hidden: document.hidden,
    backgroundFreeze: config.backgroundFreeze,
    autoNormalSpeed: config.autoNormalSpeed,
    lowDetail: config.lowDetail,
    hideCars: config.hideCars,
    lowDetailApplied: detailToggledLabels.size > 0,
    resolutionOne: config.resolutionOne,
    workers: workerKinds(),
    tuneEvents,
  });

  const setPreset = (preset) => {
    if (preset === "quality") {
      applyConfig({ fpsCap: 120, adaptive: false, pauseSkip: true, autoNormalSpeed: false, lowDetail: false, hideCars: false, carFrameStride: 1 });
    } else if (preset === "performance") {
      applyConfig({ fpsCap: 45, adaptive: true, pauseSkip: true, autoNormalSpeed: true, lowDetail: true, hideCars: false, carFrameStride: 2, resolutionOne: true });
    } else {
      applyConfig({ fpsCap: 60, adaptive: true, pauseSkip: true, autoNormalSpeed: false, lowDetail: false, hideCars: false, carFrameStride: 1 });
    }
    pushTuneEvent({ type: "preset", preset: preset || "balanced" });
  };

  const findPerfButton = (label) =>
    [...document.querySelectorAll("button.frame-perf-chart-button")]
      .find((button) => button.innerText.trim().startsWith(label)) ?? null;

  const ensurePerfPanel = () => {
    if (document.querySelector(".frame-perf-chart")) return true;
    if (typeof window.fps !== "function") return false;
    if (performance.now() - detailPanelProbeAt < 2500) return false;
    detailPanelProbeAt = performance.now();
    detailPanelOpenedByUs = true;
    window.fps();
    return false;
  };

  const closePerfPanelIfOurs = () => {
    if (!detailPanelOpenedByUs) return;
    if (!document.querySelector(".frame-perf-chart")) return;
    detailPanelOpenedByUs = false;
    window.fps?.();
  };

  const lowDetailLabels = () => {
    const labels = ["Cap LOD mid", "Hide shadows", "Res 1"];
    if (config.hideCars) labels.push("Hide cars");
    return labels;
  };

  const restoreLowDetail = () => {
    if (detailToggledLabels.size === 0) return true;
    const labels = [...detailToggledLabels];
    const buttons = labels.map(findPerfButton);
    if (buttons.some((button) => !button)) {
      ensurePerfPanel();
      return false;
    }
    for (const button of buttons) {
      if (button.className.includes("is-active")) button.click();
    }
    detailToggledLabels.clear();
    closePerfPanelIfOurs();
    return true;
  };

  const applyLowDetail = () => {
    if (isLoading()) return;
    const labels = lowDetailLabels();
    const buttons = labels.map(findPerfButton);
    if (buttons.some((button) => !button)) {
      ensurePerfPanel();
      return;
    }
    for (let index = 0; index < labels.length; index += 1) {
      const button = buttons[index];
      if (!button.className.includes("is-active")) {
        button.click();
        detailToggledLabels.add(labels[index]);
      }
    }
    closePerfPanelIfOurs();
  };

  const disable = () => {
    disposed = true;
    clearInterval(adaptiveTimer);
    clearInterval(workerModeTimer);
    clearInterval(lowDetailTimer);
    restoreLowDetail();
    config.pauseSkip = false;
    config.adaptive = false;
    config.carFrameStride = 1;
    for (const entry of workerEntries) sendWorkerConfig(entry);
    if (nativeRafId) nativeCancelAnimationFrame(nativeRafId);
    window.requestAnimationFrame = nativeRequestAnimationFrame;
    window.cancelAnimationFrame = nativeCancelAnimationFrame;
    const pending = Array.from(rafCallbacks.values());
    rafCallbacks.clear();
    for (const callback of pending) nativeRequestAnimationFrame(callback);
    window.Worker = NativeWorker;
    log("disabled for this page; workers will become neutral");
  };

  let lastAutoNormalAt = 0;

  const forceNormalSpeed = () => {
    const controls = document.querySelector(".top-right-pause-control");
    if (!controls) return false;
    const buttons = [...controls.querySelectorAll("button")];
    if (buttons.length < 3) return false;
    const selected = buttons.findIndex((button) => button.className.includes("selected"));
    if (selected !== 2) return false;
    buttons[1].click();
    lastAutoNormalAt = performance.now();
    pushTuneEvent({ type: "speed", value: 1, message: "FPS pressure: switched to 1x" });
    log("FPS pressure: switched to 1x");
    return true;
  };

  const adaptiveTimer = setInterval(() => {
    if (disposed || !config.adaptive || workerEntries.length === 0) return;
    if (currentFps > 0 && currentFps < config.lowFpsThreshold) {
      badWindows += 1;
      goodWindows = 0;
    } else if (currentFps > config.recoveryFpsThreshold) {
      goodWindows += 1;
      badWindows = 0;
    }

    if (
      badWindows >= 2
      && config.autoNormalSpeed
      && performance.now() - lastAutoNormalAt > 10_000
      && forceNormalSpeed()
    ) {
      badWindows = 0;
      return;
    }

    if (badWindows >= 2 && config.carFrameStride < config.maxCarFrameStride) {
      config.carFrameStride += 1;
      badWindows = 0;
      for (const entry of workerEntries) sendWorkerConfig(entry);
      const message = `FPS ${currentFps.toFixed(1)}: car stride -> ${config.carFrameStride}`;
      log(message);
      pushTuneEvent({ type: "stride", value: config.carFrameStride, message });
    } else if (goodWindows >= 6 && config.carFrameStride > 1) {
      config.carFrameStride -= 1;
      goodWindows = 0;
      for (const entry of workerEntries) sendWorkerConfig(entry);
      const message = `FPS ${currentFps.toFixed(1)}: car stride -> ${config.carFrameStride}`;
      log(message);
      pushTuneEvent({ type: "stride", value: config.carFrameStride, message });
    }
  }, 700);

  const syncWorkerMode = () => {
    if (disposed) return;
    const effective = effectiveWorkerConfig();
    const key = effective.pauseSkip + ":" + effective.carFrameStride + ":" + effective.freeze;
    if (key === lastWorkerModeKey) return;
    lastWorkerModeKey = key;
    for (const entry of workerEntries) sendWorkerConfig(entry);
  };

  const workerModeTimer = setInterval(syncWorkerMode, 250);
  document.addEventListener("visibilitychange", syncWorkerMode);

  const lowDetailTimer = setInterval(() => {
    if (disposed) return;
    if (config.lowDetail) applyLowDetail();
    else restoreLowDetail();
  }, 2000);

  window.__optraffic = {
    version: "0.2.0",
    status,
    setConfig: applyConfig,
    setPreset,
    setFpsCap: (value) => applyConfig({ fpsCap: value }),
    setAdaptive: (value) => applyConfig({ adaptive: Boolean(value) }),
    setCarFrameStride: (value) => applyConfig({ carFrameStride: value }),
    setLowDetail: (value) => applyConfig({ lowDetail: Boolean(value) }),
    setHideCars: (value) => applyConfig({ hideCars: Boolean(value) }),
    _applyLowDetail: applyLowDetail,
    _restoreLowDetail: restoreLowDetail,
    setResolutionOne: (value) => applyConfig({ resolutionOne: Boolean(value) }),
    disable,
    _native: {
      requestAnimationFrame: nativeRequestAnimationFrame,
      cancelAnimationFrame: nativeCancelAnimationFrame,
      Worker: NativeWorker,
    },
    _timer: adaptiveTimer,
    _workerModeTimer: workerModeTimer,
    _lowDetailTimer: lowDetailTimer,
  };
  window.optraffic = window.__optraffic;

  log(`ready: fpsCap=${config.fpsCap}, adaptive=${config.adaptive}, pauseSkip=${config.pauseSkip}`);
})();
