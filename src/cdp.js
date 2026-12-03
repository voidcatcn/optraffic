export class CdpClient {
  static async connect(url, timeoutMs = 10_000) {
    if (typeof WebSocket !== "function") {
      throw new Error("This Node.js build has no global WebSocket. Use Node.js 22 or newer.");
    }

    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`CDP WebSocket timeout: ${url}`)), timeoutMs);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener("error", (event) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${event.message || url}`));
      }, { once: true });
    });

    return new CdpClient(socket);
  }

  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;

    socket.addEventListener("message", (event) => this.#onMessage(event.data));
    socket.addEventListener("close", () => this.#onClose());
    socket.addEventListener("error", () => this.#onClose());
  }

  #onMessage(raw) {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (message.id) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(`${message.error.message} (${message.error.code})`));
      else pending.resolve(message.result ?? {});
      return;
    }

    if (!message.method) return;
    for (const listener of this.listeners.get(message.method) ?? []) {
      try {
        listener(message.params ?? {}, message);
      } catch (error) {
        console.error("[optraffic] event listener failed", error);
      }
    }
  }

  #onClose() {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("CDP connection closed"));
    }
    this.pending.clear();
  }

  on(method, listener) {
    let bucket = this.listeners.get(method);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(method, bucket);
    }
    bucket.add(listener);
    return () => bucket.delete(listener);
  }

  send(method, params = {}, timeoutMs = 15_000) {
    if (this.closed) return Promise.reject(new Error("CDP connection is closed"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, { awaitPromise = true, returnByValue = true } = {}) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description
        ?? result.exceptionDetails.text
        ?? "Runtime.evaluate failed";
      throw new Error(description);
    }
    return result.result?.value;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.socket.close();
  }
}

export async function getTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error(`DevTools endpoint returned HTTP ${response.status}`);
  return response.json();
}

export function chooseGameTarget(targets) {
  const pages = targets.filter((target) => target.type === "page" && target.webSocketDebuggerUrl);
  const webPages = pages.filter((target) => !/^about:blank/i.test(target.url));
  return webPages.find((target) => /127\.0\.0\.1|localhost|Trafficity|master/i.test(`${target.url} ${target.title}`))
    ?? webPages[0]
    ?? null;
}

export async function waitForGameTarget(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const target = chooseGameTarget(await getTargets(port));
      if (target) return target;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`No Trafficity DevTools page target on port ${port}${lastError ? `: ${lastError.message}` : ""}`);
}

export async function withGameCdp(port, fn) {
  const target = await waitForGameTarget(port, 5000);
  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  try {
    return await fn(client, target);
  } finally {
    client.close();
  }
}
