// Trka: svi algoritmi nad istim gradovima iz laboratorije, po zajedničkoj mjeri rada.

import { formatInt, formatLength, formatMs, formatNum, formatPercent, plural } from "../format.js";
import { groupMark } from "../groups.js";
import { canRun, exclusionMessage } from "../limits.js";
import { RACE_SPEEDS, createRaceClock, nearestIndex, needleJump, scaleMaxExp, scalePos, tickLabelled } from "../race-clock.js";
import { euclid } from "../render/algos/common.js";
import { moduleFor } from "../render/algos/index.js";
import { createStage } from "../render/stage.js";
import { fitView } from "../render/transform.js";
import { onThemeChange } from "../theme.js";
import { paramControls, paramsFor } from "./lab.js";

const TIMEOUT_REASON = "prekinuto poslije 20 s";
const LOW_WATER = 1500; // ispod ovoliko koraka u baferu traži se sljedeći paket
const BATCH = 500;
const DASH = "–";
const ROLL_MS = 300;
const ENTER_MS = 600; // ulaz u trku
const FINISH_MS = 200; // ruta se podeblja kad algoritam završi
const JUMP_MS = 300; // kazaljka skače na kraj poslije „Do kraja”
const SVG_NS = "http://www.w3.org/2000/svg";
const COLUMNS = ["Dužina rute", "Odstupanje", "Ukupan rad", "solve()"];

// Koraci sa početka bafera čiji je work ≤ zadatog; uklanja ih iz bafera.
export function takeUntil(buffer, work) {
  let count = 0;
  while (count < buffer.length && buffer[count].work <= work) count += 1;
  return buffer.splice(0, count);
}

function withTimeout(promise, ms) {
  let timer = 0;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(TIMEOUT_REASON), { kind: "timeout" })), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// Priprema učesnika, redom: solve() za dužinu i vrijeme, zatim pokretanje koje
// javlja korake i prebroji ukupan rad. Učesnik je { algo, title, params }.
export async function prepare(engine, participants, points, onProgress, { metric = "euclid", timeoutMs = 20000 } = {}) {
  const prepared = [];
  for (const [index, person] of participants.entries()) {
    const { algo, params = {} } = person;
    onProgress?.({ index, total: participants.length, algo, title: person.title });
    let run = null;
    let restarted = false;
    try {
      const solved = await engine.solve({ algo, points, metric, params, minTotalMs: 50 });
      run = await engine.startRun({ algo, points, metric, detail: "summary", params, count: true });
      const total = await withTimeout(run.total, timeoutMs);
      prepared.push({
        algo, ok: true, ms: solved.ms, order: solved.order, length: solved.length,
        totalWork: total.work, totalSteps: total.steps, run, params,
      });
    } catch (error) {
      run?.cancel();
      if (error?.kind === "timeout") {
        // Prekid solve() gasi nit; prekid brojanja ne.
        restarted = run === null;
        prepared.push({ algo, ok: false, reason: TIMEOUT_REASON });
      } else if (error?.kind === "python" || error?.kind === "protocol") {
        prepared.push({ algo, ok: false, reason: `greška: ${error.message}` });
      } else {
        for (const item of prepared) if (item.ok) item.run.cancel();
        throw error;
      }
    }
    if (restarted) {
      // Motor se ponovo učitao, pa stara pokretanja više ne postoje.
      for (const item of prepared) {
        if (!item.ok) continue;
        item.run = await engine.startRun({
          algo: item.algo, points, metric, detail: "summary", params: item.params, count: false,
        });
      }
    }
  }
  return prepared;
}

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

function icon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `assets/icons.svg#i-${name}`);
  svg.append(use);
  return svg;
}

// „1”, „10”, …, „1 mil.”, „1 mlrd.”
function decadeLabel(exp) {
  if (exp < 6) return formatInt(10 ** exp);
  if (exp < 9) return `${formatInt(10 ** (exp - 6))} mil.`;
  return `${formatInt(10 ** (exp - 9))} mlrd.`;
}

const citiesText = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
const speedText = (speed) => `${formatNum(speed, Number.isInteger(speed) ? 0 : 2)}×`;

// Zašto učesnik ne trči sa n gradova (null kad trči). Granica zavisi od brzine uređaja,
// koja se sazna tek kad se Python učita, pa se pita ponovo kad motor javi da je spreman.
export function laneOff(info, hasModule, n) {
  if (n > 0 && !canRun(info.name, n)) return exclusionMessage(info.name, info.title, n);
  if (!hasModule) return { title: "Prikaz koraka još nije dodat.", detail: "", hint: "" };
  return null;
}

export async function mount(el, app) {
  const { engine, store, registry, motion } = app;
  const body = el.querySelector(".section-body") ?? el;
  if (!registry || !store) {
    body.append(h("p", { class: "notice", text: "Podaci stranice se nisu učitali, pa trka ne radi." }));
    return;
  }
  const lead = h("p", { class: "section-lead" });
  el.querySelector(".section-head")?.append(lead);

  const clock = createRaceClock();
  let status = "idle"; // "idle" | "preparing" | "running" | "paused" | "done"
  let token = 0; // raste pri svakom poništavanju; stari odgovori se odbacuju
  let points = [];
  let labels = [];
  let speed = 1;
  let maxExp = 6;
  let elapsedMs = 0;
  let optimal = null;
  let hadExact = false;
  let progressText = "";
  let problem = "";
  let jump = null; // { log, anim } dok kazaljka skače na kraj skale
  let pickedMark = null; // učesnik čija je oznaka na skali izabrana (dodir ili klik)

  // ── Brojač, skala, kontrole ───────────────────────────────────────────────
  const workEl = h("p", { class: "race-work mono", text: "0" });
  const fillEl = h("span", { class: "race-scale-fill" });
  const needleEl = h("span", { class: "race-scale-needle" });
  const marksEl = h("div", { class: "race-scale-marks" });
  const ticksEl = h("div", { class: "race-scale-ticks" });
  const trackEl = h("div", { class: "race-scale-track" }, fillEl, needleEl);
  const noteEl = h("p", { class: "race-scale-note", "aria-live": "polite" });
  const scaleEl = h("div", { class: "race-scale" }, marksEl, trackEl, ticksEl, noteEl);

  const mainIcon = h("span", { class: "race-btn-icon" });
  const mainLabel = h("span");
  const mainBtn = h("button", { class: "btn-primary", type: "button", onclick: onMain }, mainIcon, mainLabel);
  const endBtn = h("button", { class: "btn-secondary", type: "button", text: "Do kraja", onclick: finishAll });
  const speedInput = h("input", { type: "range", min: "0", max: String(RACE_SPEEDS.length - 1), step: "1", "aria-label": "Brzina" });
  const speedValue = h("span", { class: "slider-value" });
  const speedBox = h("label", { class: "slider" }, h("span", { text: "Brzina" }), speedInput, speedValue);
  const meter = h("div", { class: "panel race-meter" },
    h("div", { class: "race-count" }, h("p", { class: "eyebrow", text: "Rad · osnovne operacije" }), workEl),
    scaleEl,
    h("div", { class: "race-controls" }, h("div", { class: "race-buttons" }, mainBtn, endBtn), speedBox));

  // ── Paneli i tabela ───────────────────────────────────────────────────────
  const lanes = registry.algorithms.map((info) => {
    const statusEl = h("span", { class: "race-status mono" });
    const canvas = h("canvas", { "aria-label": `Ruta: ${info.title}` });
    const offEl = h("div", { class: "race-off" });
    const footEl = h("p", { class: "race-foot mono" });
    const root = h("div", { class: "panel race-panel", "data-group": info.group },
      h("div", { class: "race-panel-head" },
        h("span", { class: "race-name" }, groupMark(info.group, 10), h("span", { text: info.title })), statusEl),
      canvas, offEl, footEl);
    // data-label: na telefonu red tabele postaje kartica, pa svaka vrijednost nosi svoj naziv.
    const cells = COLUMNS.map((label) => h("td", { class: "num", text: DASH, "data-label": label }));
    const row = h("tr", {},
      h("td", {}, h("span", { class: "name" }, groupMark(info.group, 10), h("span", { text: info.title }))), ...cells);
    const stage = createStage(canvas, { compact: true });
    stage.group = info.group;
    return {
      info, module: moduleFor(info.name), root, statusEl, canvas, offEl, footEl, row, cells, stage,
      mark: null, // oznaka cilja na skali
      off: null, // { title, detail, hint } kad ne učestvuje
      prepared: null, state: null, buffer: [], exhausted: false, fetching: false,
      final: null, // { order, length, work } kad završi
      grow: null, // animacija podebljanja završne rute
      dirty: true,
    };
  });
  const grid = h("div", { class: "race-grid" }, ...lanes.map((lane) => lane.root));
  const table = h("table", { class: "table race-table" },
    h("thead", {}, h("tr", {},
      h("th", { text: "Algoritam" }), ...COLUMNS.map((label) => h("th", { class: "num", text: label })))),
    h("tbody", {}, ...lanes.map((lane) => lane.row)));
  const optimalNote = h("p");
  const notes = h("div", { class: "race-notes" }, optimalNote,
    h("p", { text: "Vrijeme je prosjek ponovljenih pokretanja solve() u browseru." }));
  const noticeEl = h("div", { class: "notice", hidden: true });
  body.replaceChildren(noticeEl, meter, grid, table, notes);

  const len = (value) => formatLength(value, "euclid");
  const active = () => lanes.filter((lane) => lane.prepared?.ok);

  // ── Prikaz ────────────────────────────────────────────────────────────────
  function renderScale() {
    ticksEl.replaceChildren(...Array.from({ length: maxExp + 1 }, (_, exp) => {
      const tick = h("span", { class: "race-tick mono", text: decadeLabel(exp) });
      tick.style.left = `${(exp / maxExp) * 100}%`;
      if (exp === 0) tick.classList.add("is-first");
      // Na uskoj skali natpis ima svaka druga dekada (CSS sakriva ostale).
      if (!tickLabelled(exp, maxExp, true)) tick.classList.add("is-alt");
      return tick;
    }));
    const racers = active().sort((a, b) => a.prepared.totalWork - b.prepared.totalWork);
    if (pickedMark && !racers.includes(pickedMark)) pickedMark = null;
    marksEl.replaceChildren(...racers.map((lane, i) => {
      const mark = groupMark(lane.info.group, 9);
      mark.classList.add("race-mark");
      mark.classList.toggle("is-picked", lane === pickedMark);
      lane.mark = mark;
      mark.title = `${lane.info.title}: ${formatInt(lane.prepared.totalWork)}`;
      mark.style.left = `${scalePos(lane.prepared.totalWork, maxExp) * 100}%`;
      mark.dataset.row = String(i % 2);
      return mark;
    }));
  }

  function renderClock() {
    const work = jump ? 10 ** jump.log : clock.work;
    const shown = status === "idle" || status === "preparing" ? 0 : Math.min(work, 10 ** maxExp);
    workEl.textContent = formatInt(Math.floor(shown));
    workEl.classList.toggle("is-long", workEl.textContent.length > 7);
    const pos = `${scalePos(shown, maxExp) * 100}%`;
    fillEl.style.width = pos;
    needleEl.style.left = pos;
    if (problem) noteEl.textContent = problem;
    else if (status === "preparing") noteEl.textContent = progressText;
    else if (pickedMark?.prepared?.ok) {
      // Ono što miš vidi kao natpis nad oznakom, dodir dobija ovdje.
      noteEl.textContent =
        `${pickedMark.info.title} završava na ${formatInt(pickedMark.prepared.totalWork)} osnovnih operacija. ` +
        "Dodirni drugu oznaku na skali za drugi algoritam, ili istu da se vrati objašnjenje skale.";
    } else {
      noteEl.textContent =
        "Skala je eksponencijalna: rad raste 10 puta svake 2 sekunde pri brzini 1×. " +
        `Proteklo ${formatNum(elapsedMs / 1000, 1)} s. Oznake na skali pokazuju gdje koji algoritam završava.`;
    }
  }

  function renderControls() {
    const engineReady = engine?.state === "ready";
    const names = { idle: ["play", "Pokreni trku"], preparing: ["play", "Priprema…"], running: ["pause", "Pauza"], paused: ["play", "Nastavi"], done: ["rotate-ccw", "Ponovo"] };
    const [iconName, text] = names[status];
    mainIcon.replaceChildren(icon(iconName));
    mainLabel.textContent = status === "idle" && engine?.state === "loading" ? "Učitavam Python…" : text;
    mainBtn.disabled = status === "preparing" || points.length === 0 || (!engineReady && (status === "idle" || status === "done"));
    endBtn.disabled = !(status === "running" || status === "paused");
    const index = Math.max(0, RACE_SPEEDS.indexOf(speed));
    speedInput.value = String(index);
    speedInput.style.setProperty("--fill", `${(index / (RACE_SPEEDS.length - 1)) * 100}%`);
    speedValue.textContent = speedText(speed);

    noticeEl.hidden = true;
    if (!engine) {
      noticeEl.hidden = false;
      noticeEl.replaceChildren(h("span", { text: "Ovaj browser ne može pokrenuti Python, pa trka ne radi." }));
    } else if (engine.state === "failed") {
      noticeEl.hidden = false;
      noticeEl.replaceChildren(
        h("span", { text: `Python se nije učitao. ${engine.error ?? ""}` }),
        h("button", { class: "btn-secondary", type: "button", text: "Pokušaj ponovo", onclick: () => engine.retry() }));
    }
  }

  function setStatusText(lane, kind) {
    lane.statusEl.dataset.kind = kind;
    const text = { off: "van trke", wait: "čeka", work: "radi", done: "završio", idle: "" }[kind];
    lane.statusEl.replaceChildren(...(kind === "done" ? [icon("check")] : []), text);
  }

  function renderLane(lane) {
    const off = Boolean(lane.off);
    lane.root.classList.toggle("is-off", off);
    lane.canvas.hidden = off;
    lane.offEl.hidden = !off;
    if (off) {
      lane.offEl.replaceChildren(
        h("p", { class: "race-off-title", text: lane.off.title }),
        h("p", { class: "race-off-detail", text: lane.off.detail }),
        lane.off.hint ? h("p", { class: "race-off-hint", text: lane.off.hint }) : null);
      lane.footEl.textContent = "";
      setStatusText(lane, "off");
      for (const cell of lane.cells) motion.unroll(cell, DASH);
      return;
    }
    const p = lane.prepared;
    if (lane.final) {
      setStatusText(lane, "done");
      lane.footEl.textContent = `rad ${formatInt(lane.final.work)} · dužina ${len(lane.final.length)}`;
      // Red u tabeli se popuni odvrtanjem; „Do kraja” upisuje odmah.
      const duration = lane.final.instant ? 0 : ROLL_MS;
      motion.roll(lane.cells[0], lane.final.length, { format: len, from: 0, duration });
      if (optimal === null) motion.unroll(lane.cells[1], DASH);
      else {
        motion.roll(lane.cells[1], optimal > 0 ? (lane.final.length / optimal - 1) * 100 : 0, {
          format: (x) => formatPercent(x, 1, { sign: true }), from: 0, duration,
        });
      }
      motion.roll(lane.cells[2], lane.final.work, { format: formatInt, from: 0, duration });
    } else if (p?.ok && (status === "running" || status === "paused")) {
      setStatusText(lane, "work");
      lane.footEl.textContent = lane.state?.step ? lane.module.raceLine(lane.state) : "još nije počeo";
      for (const cell of lane.cells.slice(0, 3)) motion.unroll(cell, "u toku");
    } else {
      setStatusText(lane, status === "preparing" ? "wait" : "idle");
      lane.footEl.textContent = "";
      for (const cell of lane.cells.slice(0, 3)) motion.unroll(cell, DASH);
    }
    lane.cells[3].textContent = p?.ok ? formatMs(p.ms) : DASH;
    lane.dirty = true;
  }

  function renderNotes() {
    if (status === "idle" || status === "preparing") optimalNote.textContent = "";
    else if (optimal !== null) {
      optimalNote.textContent =
        `Optimalna dužina ${len(optimal)} poznata je prije početka, jer se solve() svih učesnika mjeri ` +
        "u pripremi trke; odstupanje se zato upisuje čim algoritam završi.";
    } else {
      optimalNote.textContent = hadExact
        ? "Tačan algoritam nije završio pripremu, pa najkraća ruta nije poznata i odstupanje se ne računa."
        : `Tačan algoritam nije učestvovao jer je ${citiesText(points.length)} više od njihove granice, ` +
          "pa najkraća ruta nije poznata i odstupanje se ne računa.";
    }
  }

  function renderAll() {
    const n = points.length;
    lead.textContent = n === 0
      ? "U laboratoriji još nema gradova. Dodaj ih tamo, pa se vrati da pokreneš trku."
      : `Svi algoritmi rješavaju istih ${citiesText(n)} iz laboratorije. Ne napreduju po vremenu, ` +
        "nego po zajedničkoj mjeri rada, pa se vidi koliko posla treba kojem algoritmu.";
    renderScale();
    renderClock();
    renderControls();
    for (const lane of lanes) renderLane(lane);
    renderNotes();
  }

  function draw(lane) {
    lane.dirty = false;
    if (lane.off) return;
    const { stage } = lane;
    stage.resize();
    if (!(stage.width > 0 && stage.height > 0)) return;
    stage.setView(points.length > 0 ? fitView(points, stage.width / stage.height, 0.08) : { xmin: 0, xmax: 1, ymin: 0, ymax: 1 });
    stage.clear();
    if (lane.final && !lane.state?.done) {
      stage.route(lane.final.order, "route-final");
      stage.cities({ small: true });
    } else if (lane.state) {
      lane.module.draw(stage, lane.state, { t: 1, instant: true });
    } else {
      stage.cities({ small: true });
    }
  }

  // ── Tok trke ──────────────────────────────────────────────────────────────
  // Vraća na „nije pokrenuta”: otkazuje pokretanja i čita gradove iz laboratorije.
  function reset(message = "") {
    token += 1;
    jump?.anim.cancel();
    jump = null;
    for (const lane of lanes) {
      if (lane.prepared?.ok && !lane.final) lane.prepared.run.cancel();
      lane.grow?.cancel();
      lane.grow = null;
      lane.stage.finalGrow = 1;
      Object.assign(lane, { prepared: null, state: null, buffer: [], exhausted: false, fetching: false, final: null, off: null });
    }
    const current = store.get();
    points = current.points ?? [];
    labels = current.labels ?? [];
    status = "idle";
    pickedMark = null;
    problem = message;
    optimal = null;
    elapsedMs = 0;
    maxExp = 6;
    clock.reset();
    for (const lane of lanes) {
      lane.stage.setPoints(points, labels);
      lane.off = laneOff(lane.info, Boolean(lane.module), points.length);
    }
    renderAll();
  }

  function fetchMore(lane, mine) {
    if (lane.fetching || lane.exhausted || lane.final) return;
    lane.fetching = true;
    lane.prepared.run.next(BATCH).then(
      ({ steps, done }) => {
        if (mine !== token) return;
        lane.fetching = false;
        lane.buffer.push(...steps);
        lane.exhausted = done;
        if (lane.buffer.length < LOW_WATER) fetchMore(lane, mine);
      },
      (error) => {
        if (mine !== token || error?.kind === "cancelled") return;
        reset(error?.kind === "python" ? `Greška u Pythonu: ${error.message}` : "Trka je prekinuta jer se Python ponovo učitava. Pokreni je ponovo.");
      },
    );
  }

  async function start() {
    if (!engine || engine.state !== "ready" || points.length === 0) return;
    reset();
    const mine = token;
    status = "preparing";
    const racers = lanes.filter((lane) => !lane.off);
    const n = points.length;
    const people = racers.map((lane) => {
      const values = Object.fromEntries(paramControls(lane.info.name, n, registry.defaults).map((c) => [c.key, c.value]));
      return { algo: lane.info.name, title: lane.info.title, params: paramsFor(lane.info.name, n, values) };
    });
    hadExact = racers.some((lane) => lane.info.exact);
    progressText = "Priprema…";
    renderAll();
    let prepared;
    try {
      prepared = await prepare(engine, people, points, ({ index, total, title }) => {
        if (mine !== token) return;
        progressText = `Priprema ${index + 1} / ${total} · ${title}`;
        renderClock();
      });
    } catch (error) {
      if (mine === token) reset(error?.kind === "python" ? `Greška u Pythonu: ${error.message}` : "Priprema je prekinuta jer se Python ponovo učitava. Pokreni trku ponovo.");
      return;
    }
    if (mine !== token) {
      for (const item of prepared) if (item.ok) item.run.cancel();
      return;
    }
    const nnOrder = prepared.find((item) => item.ok && item.algo === "nearest_neighbor")?.order ?? null;
    racers.forEach((lane, i) => {
      const item = prepared[i];
      lane.prepared = item;
      if (!item.ok) {
        lane.off = { title: `${lane.info.title} ne učestvuje: ${item.reason}.`, detail: "Na ovom rasporedu gradova računanje traje predugo za trku.", hint: "" };
        return;
      }
      const ctx = {
        n, points, labels, metric: "euclid", params: item.params, compact: true,
        initialOrder: lane.info.name === "two_opt" && !item.params.initial ? nnOrder : null, dist: euclid(points),
      };
      lane.state = lane.module.init(ctx);
      fetchMore(lane, mine);
    });
    const exact = active().find((lane) => lane.info.exact);
    optimal = exact ? exact.prepared.length : null;
    maxExp = scaleMaxExp(active().map((lane) => lane.prepared.totalWork));
    status = active().length > 0 ? "running" : "done";
    renderAll();
  }

  function finish(lane, final) {
    lane.final = final;
    renderLane(lane);
    // Ruta se podeblja; „Do kraja” završava bez animacije.
    lane.grow?.cancel();
    lane.grow = motion.tween(final.instant ? 0 : FINISH_MS, (t) => {
      lane.stage.finalGrow = t;
      lane.dirty = true;
    });
  }

  function finishAll() {
    if (!(status === "running" || status === "paused")) return;
    for (const lane of active()) {
      if (lane.final) continue;
      lane.prepared.run.cancel();
      lane.buffer = [];
      finish(lane, { order: lane.prepared.order, length: lane.prepared.length, work: lane.prepared.totalWork, instant: true });
    }
    const mine = { log: Math.min(clock.logWork, maxExp), anim: null };
    const from = mine.log;
    clock.finishAt(maxExp);
    status = "done";
    jump?.anim.cancel();
    jump = mine;
    mine.anim = motion.tween(JUMP_MS, (t) => {
      mine.log = needleJump(from, maxExp, t);
      if (t >= 1 && jump === mine) jump = null;
      renderClock();
    });
    renderControls();
  }

  // Ulaz u trku: slika platna laboratorije se umnoži i svaka kopija ode u svoj panel.
  function flyIn() {
    if (motion.reduced || !motion.gsap) return;
    const source = document.querySelector("#laboratorija canvas");
    const targets = lanes.filter((lane) => !lane.off).map((lane) => lane.canvas.getBoundingClientRect());
    if (!source || targets.length === 0) return;
    let url;
    try {
      url = source.toDataURL();
    } catch {
      return;
    }
    let from = source.getBoundingClientRect();
    if (!(from.width > 0) || from.bottom <= 0 || from.top >= window.innerHeight) {
      // Laboratorija nije u prikazu: kopije kreću sa vrha sekcije trke.
      const top = el.getBoundingClientRect();
      const width = 320;
      const height = from.width > 0 ? (width * from.height) / from.width : 200;
      from = { left: top.left + (top.width - width) / 2, top: Math.max(top.top, 56), width, height };
    }
    const copies = targets.map(() => {
      const copy = new Image();
      copy.src = url;
      copy.alt = "";
      Object.assign(copy.style, {
        position: "fixed", left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
        transformOrigin: "0 0", pointerEvents: "none", zIndex: "10", // ispod zaglavlja (20)
        background: "var(--surface)", borderRadius: "var(--r-md)",
        willChange: "transform, opacity",
      });
      document.body.append(copy);
      return copy;
    });
    motion.tween(ENTER_MS, (t) => {
      copies.forEach((copy, i) => {
        const to = targets[i];
        const sx = 1 + (to.width / from.width - 1) * t;
        const sy = 1 + (to.height / from.height - 1) * t;
        copy.style.transform = `translate(${(to.left - from.left) * t}px, ${(to.top - from.top) * t}px) scale(${sx}, ${sy})`;
        copy.style.opacity = String(Math.min(1, (1 - t) / 0.25));
      });
    }, {
      ease: "inOut",
      onDone() {
        for (const copy of copies) copy.remove();
      },
    });
  }

  function onMain() {
    if (status === "idle") {
      start();
      if (status === "preparing") flyIn();
    } else if (status === "done") start();
    else if (status === "running") status = "paused";
    else if (status === "paused") status = "running";
    renderControls();
  }

  speedInput.addEventListener("input", () => {
    speed = RACE_SPEEDS[Number(speedInput.value)] ?? 1;
    renderControls();
  });

  // Dodir ili klik na red oznaka bira najbližu: njen algoritam i ukupan rad ispisuju
  // se ispod skale (mišem to pokazuje i natpis nad oznakom).
  marksEl.addEventListener("click", (event) => {
    const racers = active();
    const box = marksEl.getBoundingClientRect();
    if (racers.length === 0 || !(box.width > 0)) return;
    const x = (event.clientX - box.left) / box.width;
    const lane = racers[nearestIndex(racers.map((item) => scalePos(item.prepared.totalWork, maxExp)), x)];
    pickedMark = pickedMark === lane ? null : lane;
    for (const item of racers) item.mark?.classList.toggle("is-picked", item === pickedMark);
    renderClock();
  });

  // ── Petlja ────────────────────────────────────────────────────────────────
  let last = performance.now();
  function frame(now) {
    const dt = now - last;
    last = now;
    if (status === "running") {
      const racing = active().filter((lane) => !lane.final);
      // Sat ne ide ispred koraka koji još putuju, da rad ostane zajednička mjera:
      // najdalje do posljednjeg koraka koji je stigao svakom učesniku.
      let reach = Infinity;
      for (const lane of racing) {
        if (!lane.exhausted) reach = Math.min(reach, lane.buffer.at(-1)?.work ?? lane.state.work);
      }
      const before = clock.logWork;
      clock.advance(dt, speed);
      if (!clock.holdAt(reach, before)) elapsedMs += Math.min(Math.max(dt, 0), 100);
      for (const lane of racing) {
        const steps = takeUntil(lane.buffer, clock.work);
        if (steps.length > 0) {
          for (const step of steps) lane.module.apply(lane.state, step);
          lane.dirty = true;
          if (lane.state.done) {
            const best = lane.state.best ?? lane.prepared;
            finish(lane, { order: best.order, length: best.length, work: lane.state.work });
          } else {
            lane.footEl.textContent = lane.module.raceLine(lane.state);
          }
        }
        if (lane.buffer.length < LOW_WATER) fetchMore(lane, token);
      }
      if (active().every((lane) => lane.final)) {
        status = "done";
        renderControls();
      }
      renderClock();
    }
    for (const lane of lanes) if (lane.dirty) draw(lane);
    requestAnimationFrame(frame);
  }

  const redraw = () => {
    for (const lane of lanes) lane.dirty = true;
  };
  onThemeChange(redraw);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(redraw).observe(grid);

  store.subscribe((_, patch) => {
    if (patch && !("points" in patch)) return;
    reset();
  });
  engine?.onState((state) => {
    // Motor se ponovo učitava i tokom naše pripreme (prekid poslije 20 s); tada se ne poništava.
    if (state !== "ready" && (status === "running" || status === "paused")) {
      reset("Trka je prekinuta jer se Python ponovo učitava. Pokreni je ponovo.");
    } else if (state === "ready" && status === "idle") {
      // Sa motorom stiže i izmjerena brzina uređaja: granice se čitaju ponovo.
      reset(problem);
    } else renderControls();
  });

  reset();
  requestAnimationFrame(frame);
}
