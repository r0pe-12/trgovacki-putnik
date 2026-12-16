// Pozadinska nit: učitava Pyodide i paket `tsp`, pa izvršava zahtjeve stranice.
//
// Zahtjev:  { id, type, … }
// Odgovor:  { id, ok: true, json }  (tekst iz Pythona, neizmijenjen)
//           { id, ok: false, error: { kind: "python" | "protocol", message } }
// Događaji: { type: "ready", pyodide, python, loadMs: { pyodide, files, import } }
//           { type: "init-error", message }
//           { type: "total", runId, steps, work }
import { loadPyodide } from "../../vendor/pyodide/pyodide.mjs";

const ROOT = new URL("../../../", import.meta.url); // korijen repozitorija
const HOME = "/home/pyodide/";
const COUNT_SLICE_MS = 8;

let api = null; // Python modul tsp_web
const counting = new Set(); // pokretanja čije brojanje još traje

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Fajl ${url.pathname} nije učitan (${response.status}).`);
  return response.text();
}

async function init() {
  const t0 = performance.now();
  const pyodide = await loadPyodide({
    indexURL: new URL("../../vendor/pyodide/", import.meta.url).href,
  });
  const t1 = performance.now();
  const names = JSON.parse(await fetchText(new URL("./py-files.json", import.meta.url)));
  const files = [
    ...names.map((name) => ({ url: new URL(name, ROOT), path: HOME + name })),
    { url: new URL("web/py/tsp_web.py", ROOT), path: HOME + "tsp_web.py" },
  ];
  const bodies = await Promise.all(files.map((file) => fetchText(file.url)));
  files.forEach((file, index) => {
    pyodide.FS.mkdirTree(file.path.slice(0, file.path.lastIndexOf("/")));
    pyodide.FS.writeFile(file.path, bodies[index]);
  });
  const t2 = performance.now();
  api = pyodide.pyimport("tsp_web");
  const python = pyodide.runPython("import platform; platform.python_version()");
  const t3 = performance.now();
  postMessage({
    type: "ready",
    pyodide: pyodide.version,
    python,
    loadMs: { pyodide: t1 - t0, files: t2 - t1, import: t3 - t2 },
  });
}

// Posljednji red izuzetka, bez imena klase.
function pythonMessage(error) {
  const lines = String(error?.message ?? error).trim().split("\n");
  return lines[lines.length - 1].replace(/^[A-Za-z_][\w.]*:\s*/, "");
}

function countSlice(runId) {
  if (!counting.has(runId)) return;
  let reply;
  try {
    reply = JSON.parse(api.count_slice(runId, COUNT_SLICE_MS));
  } catch {
    counting.delete(runId); // pokretanje je u međuvremenu zatvoreno
    return;
  }
  if (reply.finished) {
    counting.delete(runId);
    postMessage({ type: "total", runId, steps: reply.steps, work: reply.work });
    return;
  }
  // Novi zadatak umjesto petlje: zahtjevi stranice ulaze između odsječaka.
  setTimeout(() => countSlice(runId), 0);
}

function execute(m) {
  switch (m.type) {
    case "start": {
      const json = api.start(
        m.runId, m.algo, JSON.stringify(m.points), m.metric, m.detail,
        JSON.stringify(m.params ?? {}), m.minorBudget, m.keyBudget, Boolean(m.count),
      );
      if (m.count) {
        counting.add(m.runId);
        setTimeout(() => countSlice(m.runId), 0);
      }
      return json;
    }
    case "batch":
      return api.next_batch(m.runId, m.maxSteps, m.maxBytes);
    case "cancel":
      counting.delete(m.runId);
      api.cancel(m.runId);
      return "null";
    case "solve":
      return api.solve(
        m.algo, JSON.stringify(m.points), m.metric, JSON.stringify(m.params ?? {}), m.minTotalMs,
      );
    case "randomPoints":
      return api.random_points(m.n, m.seed);
    default:
      return undefined;
  }
}

self.onmessage = (event) => {
  const m = event.data;
  if (!api) {
    postMessage({ id: m.id, ok: false, error: { kind: "protocol", message: "Motor nije spreman." } });
    return;
  }
  let json;
  try {
    json = execute(m);
  } catch (error) {
    postMessage({ id: m.id, ok: false, error: { kind: "python", message: pythonMessage(error) } });
    return;
  }
  if (json === undefined) {
    const message = `Nepoznata vrsta poruke: ${m.type}`;
    postMessage({ id: m.id, ok: false, error: { kind: "protocol", message } });
    return;
  }
  postMessage({ id: m.id, ok: true, json });
};

init().catch((error) => {
  postMessage({ type: "init-error", message: String(error?.message ?? error) });
});
