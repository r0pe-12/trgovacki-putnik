// Most između stranice i pozadinske niti u kojoj radi Pyodide.
// Poruke su opisane u web/js/engine/worker.js.

import { STEP_BUDGET } from "../limits.js";

export class EngineError extends Error {
  // kind: "init" | "python" | "protocol" | "timeout" | "aborted" | "cancelled"
  constructor(kind, message) {
    super(message);
    this.name = "EngineError";
    this.kind = kind;
  }
}

// Najveća veličina jednog paketa koraka (znakova JSON teksta).
export const MAX_BATCH_BYTES = 262144;

// onReady(info) se zove kad se nit javi spremna, prije nego što sekcije saznaju za
// to: tu se iz info.calibrationMs postavlja brzina uređaja (limits.js).
export function createEngine({ workerUrl, WorkerCtor = Worker, solveTimeoutMs = 20000, onReady = null }) {
  let worker = null;
  let state = "loading";
  let info = null;
  let error = null;
  let nextId = 1;
  let nextRunId = 1;
  const listeners = new Set();
  const readyWaiters = [];
  const pending = new Map(); // id → { resolve, reject, onSent, timer }
  const queue = []; // poruke koje čekaju da nit bude spremna
  const runs = new Map(); // runId → zapis pokretanja

  function setState(next) {
    if (state === next) return;
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  function boot() {
    const current = new WorkerCtor(workerUrl, { type: "module" });
    worker = current;
    // Poruke ugašene niti se ne čitaju.
    current.onmessage = (event) => {
      if (worker === current) handle(event.data);
    };
    current.onerror = (event) => {
      if (worker !== current || state !== "loading") return;
      event.preventDefault?.();
      fail(event.message || "Pozadinska nit se nije pokrenula.");
    };
  }

  function fail(message) {
    error = String(message);
    info = null;
    rejectAll(() => new EngineError("init", error));
    setState("failed");
    for (const waiter of readyWaiters.splice(0)) waiter.reject(new EngineError("init", error));
  }

  function rejectAll(makeError) {
    queue.length = 0;
    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) {
      clearTimeout(entry.timer);
      entry.reject(makeError());
    }
    for (const run of runs.values()) run.dead = true;
    runs.clear();
  }

  function handle(message) {
    if (message.type === "ready") {
      info = {
        pyodide: message.pyodide, python: message.python, loadMs: message.loadMs,
        calibrationMs: message.calibrationMs ?? null,
      };
      error = null;
      try {
        onReady?.(info);
      } catch (reason) {
        console.error("onReady", reason);
      }
      setState("ready");
      for (const waiter of readyWaiters.splice(0)) waiter.resolve();
      for (const queued of queue.splice(0)) post(queued);
      return;
    }
    if (message.type === "init-error") {
      fail(message.message);
      return;
    }
    if (message.type === "total") {
      runs.get(message.runId)?.resolveTotal({ steps: message.steps, work: message.work });
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return; // odgovor na zahtjev koji je u međuvremenu otkazan
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (!message.ok) {
      entry.reject(new EngineError(message.error?.kind ?? "protocol", message.error?.message ?? ""));
      return;
    }
    let value;
    try {
      value = JSON.parse(message.json);
    } catch {
      entry.reject(new EngineError("protocol", "Odgovor pozadinske niti nije ispravan JSON."));
      return;
    }
    entry.resolve(value);
  }

  function post(message) {
    const entry = pending.get(message.id);
    if (!entry) return; // otkazano dok je čekalo u redu
    entry.onSent?.(entry);
    worker.postMessage(message);
  }

  // Šalje zahtjev; vraća { id, promise }.
  function request(type, fields, onSent) {
    const id = nextId++;
    const promise = new Promise((resolve, reject) => {
      if (state === "failed") {
        reject(new EngineError("init", error ?? ""));
        return;
      }
      pending.set(id, { resolve, reject, onSent, timer: undefined });
      const message = { id, type, ...fields };
      if (state === "ready") post(message);
      else queue.push(message);
    });
    return { id, promise };
  }

  // Gasi nit i pravi novu; svi zahtjevi u toku se odbijaju.
  function restart(makeError) {
    worker.terminate();
    rejectAll(makeError);
    info = null;
    error = null;
    boot();
    if (state === "failed") {
      state = "loading";
      for (const listener of [...listeners]) listener(state);
    } else {
      setState("loading");
    }
  }

  function makeRun(id, n, record) {
    const inFlight = new Map(); // id zahtjeva → reject
    return {
      id,
      n,
      total: record.total,
      next(maxSteps = 500) {
        if (record.cancelled) return Promise.reject(new EngineError("cancelled", "Pokretanje je otkazano."));
        if (record.dead) return Promise.reject(new EngineError("aborted", "Motor je ponovo pokrenut."));
        const sent = request("batch", { runId: id, maxSteps, maxBytes: MAX_BATCH_BYTES });
        return new Promise((resolve, reject) => {
          inFlight.set(sent.id, reject);
          sent.promise.then(
            (value) => {
              inFlight.delete(sent.id);
              resolve(value);
            },
            (reason) => {
              inFlight.delete(sent.id);
              reject(reason);
            },
          );
        });
      },
      cancel() {
        if (record.cancelled) return;
        record.cancelled = true;
        for (const [requestId, reject] of inFlight) {
          pending.delete(requestId); // zakasnio odgovor se odbacuje
          reject(new EngineError("cancelled", "Pokretanje je otkazano."));
        }
        inFlight.clear();
        runs.delete(id);
        if (record.dead || state === "failed") return;
        request("cancel", { runId: id }).promise.catch(() => {});
      },
    };
  }

  boot();

  return {
    get state() {
      return state;
    },
    get info() {
      return info;
    },
    get error() {
      return error;
    },
    onState(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    ready() {
      if (state === "ready") return Promise.resolve();
      if (state === "failed") return Promise.reject(new EngineError("init", error ?? ""));
      return new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }));
    },
    retry() {
      restart(() => new EngineError("aborted", "Motor je ponovo pokrenut."));
    },
    async startRun({
      algo,
      points,
      metric = "euclid",
      detail = "full",
      params = {},
      minorBudget = STEP_BUDGET.minor,
      keyBudget = STEP_BUDGET.key,
      count = true,
    }) {
      const runId = nextRunId++;
      const record = { cancelled: false, dead: false, resolveTotal: null, total: null };
      record.total = new Promise((resolve) => (record.resolveTotal = resolve));
      runs.set(runId, record);
      try {
        const { n } = await request("start", {
          runId, algo, points, metric, detail, params, minorBudget, keyBudget, count,
        }).promise;
        return makeRun(runId, n, record);
      } catch (reason) {
        runs.delete(runId);
        throw reason;
      }
    },
    solve({ algo, points, metric = "euclid", params = {}, minTotalMs = 50 }) {
      // Sat teče od trenutka kad zahtjev ode niti, ne dok čeka učitavanje.
      const sent = request("solve", { algo, points, metric, params, minTotalMs }, (entry) => {
        entry.timer = setTimeout(() => {
          if (!pending.delete(sent.id)) return;
          entry.reject(new EngineError("timeout", "Računanje je trajalo predugo i prekinuto je."));
          restart(() => new EngineError("aborted", "Motor je ponovo pokrenut."));
        }, solveTimeoutMs);
      });
      return sent.promise;
    },
    abortSolve() {
      restart(() => new EngineError("aborted", "Računanje je prekinuto."));
    },
    randomPoints(n, seed) {
      return request("randomPoints", { n, seed }).promise;
    },
  };
}
