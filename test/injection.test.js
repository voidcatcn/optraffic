import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const injectionUrl = new URL("../src/injected.js", import.meta.url);

async function loadInjected(overrides = {}, dom = null) {
  const source = await readFile(injectionUrl, "utf8");
  const blobs = new Map();
  let blobId = 0;
  let loading = false;
  let hidden = false;
  class TestURL extends URL {
    static createObjectURL(blob) {
      const url = `blob:optraffic-test-${++blobId}`;
      blobs.set(url, blob);
      return url;
    }
    static revokeObjectURL() {}
  }
  class NativeWorker {
    constructor(url, options) {
      this.url = String(url);
      this.options = options;
      this.messages = [];
    }
    postMessage(message) {
      this.messages.push(message);
    }
    terminate() {
      this.terminated = true;
    }
  }

  const window = {
    Worker: NativeWorker,
    requestAnimationFrame(callback) {
      return setTimeout(() => callback(Date.now()), 0);
    },
    cancelAnimationFrame(id) {
      clearTimeout(id);
    },
  };
  window.top = window;
  window.window = window;
  window.__OPTRAFFIC_BOOTSTRAP__ = {
    adaptive: false,
    workerStartupGuardMs: 0,
    log: false,
    ...overrides,
  };

  const context = vm.createContext({
    window,
    location: { href: "http://127.0.0.1:56957/" },
    localStorage: {
      values: new Map(),
      setItem(key, value) { this.values.set(key, value); },
      removeItem(key) { this.values.delete(key); },
    },
    console: { info() {}, warn() {}, error: console.error },
    document: {
      get hidden() { return hidden; },
      addEventListener() {},
      querySelector(selector) {
        if (loading && selector.includes("loading-save-overlay")) return { className: "loading-save-overlay" };
        return dom?.querySelector?.(selector) ?? null;
      },
      querySelectorAll(selector) { return dom?.querySelectorAll?.(selector) ?? []; },
    },
    URL: TestURL,
    Blob,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    performance,
    TypeError,
  });
  vm.runInContext(source, context);
  return {
    window,
    NativeWorker,
    blobs,
    setLoading(value) { loading = value; },
    setHidden(value) { hidden = value; },
  };
}

test("installs the public API and restores native primitives", async () => {
  const { window, NativeWorker } = await loadInjected();
  try {
    assert.equal(window.__optraffic.version, "0.5.0");
    assert.equal(window.optraffic, window.__optraffic);
    assert.notEqual(window.Worker, NativeWorker);
    assert.equal(window.__optraffic.status().pauseSkip, true);
    window.__optraffic.disable();
    assert.equal(window.Worker, NativeWorker);
    assert.equal(window.requestAnimationFrame, window.__optraffic._native.requestAnimationFrame);
  } finally {
    window.__optraffic.disable();
  }
});

test("wraps only car workers and forwards control state", async () => {
  const { window, blobs } = await loadInjected({ carFrameStride: 2 });
  try {
    const car = new window.Worker("http://127.0.0.1/car-worker.abc123.js");
    const other = new window.Worker("http://127.0.0.1/pathfinding-worker.abc123.js");
    assert.match(car.url, /^blob:optraffic-test-/);
    assert.equal(other.url, "http://127.0.0.1/pathfinding-worker.abc123.js");
    assert.equal(car.messages[0].__optraffic, true);
    assert.equal(car.messages[0].config.carFrameStride, 2);
    window.__optraffic.setCarFrameStride(3);
    assert.equal(car.messages.at(-1).config.carFrameStride, 3);
    assert.ok(blobs.has(car.url));
    car.terminate();
    assert.equal(car.terminated, true);
  } finally {
    window.__optraffic.disable();
  }
});

test("worker wrapper reads SharedArrayBuffer pause and frame counters", async () => {
  const { window, blobs } = await loadInjected({ carFrameStride: 2, pauseSkip: true });
  try {
    const car = new window.Worker("http://127.0.0.1/car-worker.abc123.js");
    const source = await blobs.get(car.url).text();

    const posted = [];
    const events = [];
    let handlerCalls = 0;
    const self = {
      addEventListener(type, listener) {
        if (type === "message") events.push(listener);
      },
      postMessage(message) {
        posted.push(message);
      },
    };
    const context = vm.createContext({
      self,
      Int32Array,
      WeakSet,
      ArrayBuffer,
      SharedArrayBuffer,
      Atomics,
      importScripts() {
        self.addEventListener("message", () => {
          handlerCalls += 1;
        });
      },
    });
    vm.runInContext(source, context);

    const pause = new SharedArrayBuffer(4);
    const frame = new SharedArrayBuffer(4);
    const pauseView = new Int32Array(pause);
    const frameView = new Int32Array(frame);
    const dispatch = (data) => {
      const event = { data, stopImmediatePropagation() {} };
      for (const listener of events) listener(event);
    };

    dispatch({ pauseStateBuffer: pause, frameCounterBuffer: frame });
    const workerState = self.__optrafficWorkerStatus();
    assert.equal(workerState.pauseState, true);
    assert.equal(workerState.frameCounter, true);
    assert.equal(workerState.carFrameStride, 2);
    assert.equal(workerState.pauseValue, 0);
    assert.equal(workerState.shouldSkip, false);
    handlerCalls = 0;
    pauseView[0] = 1;
    dispatch("frame");
    assert.equal(handlerCalls, 0);
    assert.deepEqual(posted, ["done"]);

    pauseView[0] = 0;
    frameView[0] = 1;
    dispatch("frame");
    assert.equal(handlerCalls, 0, "odd frame is skipped at stride 2");
    assert.deepEqual(posted, ["done", "done"]);

    frameView[0] = 2;
    dispatch("frame");
    assert.equal(handlerCalls, 1, "even frame reaches the game handler");

    handlerCalls = 0;
    const postedBeforeFreeze = posted.length;
    dispatch({
      __optraffic: true,
      type: "config",
      config: { pauseSkip: false, freeze: true, carFrameStride: 1 },
    });
    dispatch("frame");
    assert.equal(handlerCalls, 0, "background freeze skips the worker tick");
    assert.equal(posted.length, postedBeforeFreeze + 1);
  } finally {
    window.__optraffic.disable();
  }
});

test("keeps worker frame skipping disabled while the game is loading", async () => {
  const { window, setLoading } = await loadInjected({
    carFrameStride: 3,
    pauseSkip: true,
    workerStartupGuardMs: 0,
  });
  try {
    setLoading(true);
    const car = new window.Worker("http://127.0.0.1/car-worker.loading.js");
    assert.equal(car.messages[0].config.pauseSkip, false);
    assert.equal(car.messages[0].config.carFrameStride, 1);
    assert.equal(window.__optraffic.status().loading, true);

    setLoading(false);
    await new Promise((resolve) => setTimeout(resolve, 320));
    assert.equal(car.messages.at(-1).config.pauseSkip, true);
    assert.equal(car.messages.at(-1).config.carFrameStride, 3);
    assert.equal(window.__optraffic.status().loading, false);
  } finally {
    window.__optraffic.disable();
  }
});

test("exposes page-level performance controls", async () => {
  const { window } = await loadInjected();
  try {
    window.__optraffic.setConfig({
      backgroundFreeze: false,
      autoNormalSpeed: true,
      pausedFpsCap: 10,
      hiddenFpsCap: 2,
    });
    window.__optraffic.setLowDetail(true);
    window.__optraffic.setHideCars(true);
    const status = window.__optraffic.status();
    assert.equal(status.backgroundFreeze, false);
    assert.equal(status.autoNormalSpeed, true);
    assert.equal(status.lowDetail, true);
    assert.equal(status.hideCars, true);
    assert.equal(status.renderToggles, true);
    assert.equal(status.effectiveFpsCap, 60);
  } finally {
    window.__optraffic.disable();
  }
});

test("applies and restores low-detail render toggles without touching pre-enabled toggles", async () => {
  class FakeButton {
    constructor(text, active = false) {
      this.innerText = text;
      this.active = active;
      this.clickCount = 0;
      this.className = "frame-perf-chart-button" + (active ? " is-active" : "");
    }
    click() {
      this.active = !this.active;
      this.clickCount += 1;
      this.className = "frame-perf-chart-button" + (this.active ? " is-active" : "");
    }
  }
  const cap = new FakeButton("Cap LOD mid");
  const shadows = new FakeButton("Hide shadows", true);
  const resolution = new FakeButton("Res 1×");
  const hideCars = new FakeButton("Hide cars");
  const buttons = [cap, shadows, resolution, hideCars];
  let panelOpen = true;
  const dom = {
    querySelector(selector) {
      if (selector === ".frame-perf-chart") return panelOpen ? {} : null;
      return null;
    },
    querySelectorAll(selector) {
      return selector === "button.frame-perf-chart-button" ? buttons : [];
    },
  };
  const { window } = await loadInjected({ lowDetail: false }, dom);
  window.fps = () => { panelOpen = !panelOpen; };
  try {
    window.__optraffic._setAutoDetailLevel(3);
    window.__optraffic._applyLowDetail();
    assert.equal(cap.active, true);
    assert.equal(shadows.active, true);
    assert.equal(resolution.active, true);
    assert.equal(hideCars.active, true);
    assert.equal(shadows.clickCount, 0, "already-active shadows toggle is not claimed");

    window.__optraffic._setAutoDetailLevel(0);
    window.__optraffic._restoreLowDetail();
    assert.equal(cap.active, false);
    assert.equal(shadows.active, true);
    assert.equal(resolution.active, false);
    assert.equal(hideCars.active, false);
  } finally {
    window.__optraffic.disable();
  }
});

test("freezes car workers while the window is hidden", async () => {
  const { window, setHidden } = await loadInjected({ backgroundFreeze: true, workerStartupGuardMs: 0 });
  try {
    setHidden(true);
    const status = window.__optraffic.status();
    assert.equal(status.hidden, true);
    assert.equal(status.effectiveWorkerMode.freeze, true);
  } finally {
    window.__optraffic.disable();
  }
});

test("performance and extreme presets do not touch render toggles", async () => {
  const { window } = await loadInjected();
  try {
    for (const preset of ["performance", "extreme"]) {
      window.__optraffic.setPreset(preset);
      const status = window.__optraffic.status();
      assert.equal(status.renderToggles, false, preset + " renderToggles");
      assert.equal(status.lowDetail, false, preset + " lowDetail");
      assert.equal(status.hideCars, false, preset + " hideCars");
      assert.equal(status.adaptiveDetail, false, preset + " adaptiveDetail");
      assert.equal(status.resolutionOne, false, preset + " resolutionOne");
    }
  } finally {
    window.__optraffic.disable();
  }
});

test("in-game overlay source is valid JavaScript", async () => {
  const source = await readFile(new URL("../src/overlay.js", import.meta.url), "utf8");
  assert.doesNotThrow(() => new vm.Script(source));
  assert.match(source, /optraffic:settings:v2/);
  assert.match(source, /ctrlKey && event\.shiftKey/);
  assert.match(source, /top-pack-progress-center-row/);
  assert.match(source, /save-browser-list\.settings-list/);
});
