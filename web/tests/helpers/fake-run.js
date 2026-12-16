// Lažno pokretanje za testove plejera. `batches` je niz paketa (nizova koraka);
// posljednji paket nosi done: true. Svaki next() čeka dok ga test ne riješi
// pozivom resolveNext() ili rejectNext().
export function createFakeRun(batches, { auto = false } = {}) {
  const waiting = [];
  let served = 0;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const run = {
    id: 1,
    n: 0,
    calls: 0,
    cancelled: false,
    total: new Promise(() => {}),
    get pendingCount() {
      return waiting.length;
    },
    next() {
      run.calls += 1;
      const promise = new Promise((resolve, reject) => waiting.push({ resolve, reject }));
      if (auto) run.resolveNext();
      return promise;
    },
    cancel() {
      run.cancelled = true;
    },
    // Rješava najstariji next() sljedećim paketom; čeka da se nastavci izvrše.
    resolveNext() {
      const entry = waiting.shift();
      if (!entry) throw new Error("nijedan next() ne čeka");
      const steps = batches[served] ?? [];
      served += 1;
      entry.resolve({ steps, done: served >= batches.length });
      return flush();
    },
    rejectNext(error) {
      const entry = waiting.shift();
      if (!entry) throw new Error("nijedan next() ne čeka");
      entry.reject(error);
      return flush();
    },
    flush,
  };
  return run;
}

// n koraka { type: "x", i } i na kraju { type: "done" }.
export function makeSteps(n) {
  const steps = Array.from({ length: n }, (_, i) => ({ type: "x", i }));
  steps.push({ type: "done", i: n });
  return steps;
}
