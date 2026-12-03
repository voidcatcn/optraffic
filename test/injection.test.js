import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const injectionUrl = new URL("../src/injected.js", import.meta.url);

async function loadInjected(overrides = {}) {
  const source = await readFile(injectionUrl, "utf8");
  const blobs = new Map();
  let blobId = 0;
  let loading = false;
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
    document: { querySelector() { return loading ? { className: "loading-save-overlay" } : null; } },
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
  return { window, NativeWorker, blobs, setLoading(value) { loading = value; } };
}

test("installs the public API and restores native primitives", async () => {
  const { window, NativeWorker } = await loadInjected();
  try {
    assert.equal(window.__optraffic.version, "0.1.1");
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
