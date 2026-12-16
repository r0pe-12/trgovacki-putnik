// Lažna pozadinska nit za testove mosta: bilježi poslate poruke, a test joj
// preko emit() podmeće odgovore.
export function createFakeWorkerCtor() {
  const instances = [];
  class Ctor {
    constructor(url, options) {
      this.url = url;
      this.options = options;
      this.sent = [];
      this.terminated = false;
      this.onmessage = null;
      this.onerror = null;
      instances.push(this);
    }
    postMessage(message) {
      this.sent.push(message);
    }
    terminate() {
      this.terminated = true;
    }
    emit(message) {
      this.onmessage?.({ data: message });
    }
    emitError(message) {
      this.onerror?.({ message, preventDefault() {} });
    }
  }
  return { Ctor, instances };
}

export const READY = {
  type: "ready",
  pyodide: "314.0.8",
  python: "3.14.2",
  loadMs: { pyodide: 600, files: 10, import: 14 },
};
