// Laboratorija: gradovi na platnu, izbor algoritma, plejer i prikaz koraka.
// Čiste funkcije (runPlan, paramControls, paramsFor) koriste i trka i mapa.

import { purposeFor, renderRefs } from "../content.js";
import { report } from "../dev/report.js";
import { formatInt, formatNum, plural } from "../format.js";
import { GROUPS, groupMark } from "../groups.js";
import { WORLD_VIEW, circleLayout, clusterLayout, randomLayout, schoolLayout, viewFor, worldWidthFor } from "../layouts.js";
import { LIMITS, MAX_CITIES, canRun, detailFor, exclusionMessage, heldKarpSampledFrom, maxCities } from "../limits.js";
import { SPEEDS, createPlayer } from "../player.js";
import { euclid } from "../render/algos/common.js";
import { moduleFor } from "../render/algos/index.js";
import { lerpRoute, morphSamples, pairRoutes } from "../render/morph.js";
import { createStage } from "../render/stage.js";
import { fitView } from "../render/transform.js";
import { onThemeChange } from "../theme.js";
import { coarsePointer, hitRadius, isCoarse, tapSlop, togglePick } from "../touch.js";

// Šta sekcija radi za dati algoritam i broj gradova.
export function runPlan(algo, n, title = algo) {
  if (n <= 0) return { kind: "empty" };
  if (!canRun(algo, n)) return { kind: "excluded", message: exclusionMessage(algo, title, n) };
  return { kind: "run", detail: detailFor(algo, n) };
}

const INITIAL_OPTIONS = [
  { value: "nn", label: "Najbliži susjed iz grada 0" },
  { value: "given", label: "Redom kojim su gradovi dodati" },
];

// Kontrole u bloku „Podešavanja”, sa početnim vrijednostima iz registra.
export function paramControls(algo, n, defaults) {
  const base = defaults?.[algo] ?? {};
  const seed = { key: "seed", label: "Novo sjeme", type: "seed", value: base.seed ?? 0 };
  if (algo === "two_opt") {
    return [
      { key: "initial", label: "Početna ruta", type: "select", value: "nn", options: INITIAL_OPTIONS },
    ];
  }
  if (algo === "simulated_annealing") {
    return [
      { key: "t0_factor", label: "Početna temperatura", type: "range", min: 0.25, max: 4, step: 0.25, value: base.t0_factor ?? 1, decimals: 2 },
      { key: "cooling", label: "Hlađenje (α)", type: "range", min: 0.9, max: 0.995, step: 0.005, value: base.cooling ?? 0.98, decimals: 3 },
      seed,
    ];
  }
  if (algo === "ant_colony") {
    return [
      { key: "ants", label: "Broj mrava (m)", type: "range", min: 1, max: 20, step: 1, value: base.ants ?? Math.max(1, Math.min(n, 20)), decimals: 0 },
      { key: "rho", label: "Isparavanje (ρ)", type: "range", min: 0.05, max: 0.9, step: 0.05, value: base.rho ?? 0.3, decimals: 2 },
      seed,
    ];
  }
  return [];
}

// Parametri za motor iz vrijednosti kontrola.
export function paramsFor(algo, n, values) {
  if (algo === "two_opt") {
    return values.initial === "given" ? { initial: Array.from({ length: n }, (_, i) => i) } : {};
  }
  if (algo === "simulated_annealing") {
    return { t0_factor: values.t0_factor, cooling: values.cooling, seed: values.seed };
  }
  if (algo === "ant_colony") return { ants: values.ants, rho: values.rho, seed: values.seed };
  return {};
}

const PRESETS = [
  { key: "school", label: "Školski primjer" },
  { key: "random", label: "Nasumično" },
  { key: "circle", label: "Krug" },
  { key: "clusters", label: "Klasteri" },
];
// Uputstvo uz platno: na uređaju sa dodirom govori o dodiru, inače o kliku.
export function hintText({ count, coarse }) {
  if (count === 0) return `Dodaj gradove ${coarse ? "dodirom" : "klikom"} na platno ili izaberi gotov raspored.`;
  if (count >= MAX_CITIES) return `Najviše ${MAX_CITIES} gradova.`;
  return `${coarse ? "dodir" : "klik"} dodaje grad · prevlačenje ga pomjera`;
}
// Ispod ove širine prozora važi raspored za telefon i tablet (responsive.css).
const SMALL_SCREEN = "(max-width: 1279px)";
const SVG_NS = "http://www.w3.org/2000/svg";
const FX_MS = { swap: 240 };
const FX_DEFAULT_MS = 180;
const ALGO_MS = 500; // morf pri promjeni algoritma
const FADE_MS = 300; // stara ruta blijedi kad nema u šta da pređe
const LINE_MS = 120; // linija pseudokoda
const WHAT_MS = 100; // opis koraka
export const READ_MS = 400; // toliko tekst koraka mora da stoji da bi se sljedeći pretopio
const CODE_MARGIN = 24; // prostor iznad i ispod istaknute linije pseudokoda pri skrolu

// Opis koraka se pretapa samo kad je prethodni stajao dovoljno dugo da se pročita;
// pri brzom puštanju bi se pretapanje stalno prekidalo i tekst bi ostao poluproziran.
export function fadesText({ instant, shownMs }) {
  return !instant && shownMs >= READ_MS;
}

// Statistika dok algoritam ne radi (nema gradova, isključen je zbog granice,
// Python se učitava): nazivi ćelija ostaju, vrijednosti su crtice.
export function idleStats(module, ctx) {
  if (!module) return null;
  return module.stats(module.init(ctx)).map((cell) => ({ label: cell.label, value: "–", note: "" }));
}

// Legenda platna opisuje samo ono što se upravo crta. Bez pokretanja je prazna,
// a poslije završetka na platnu je samo završna ruta (modul može zadati svoje).
export function legendItems(module, state, exact = false) {
  if (!module || !state) return [];
  const own = module.legendFor?.(state);
  if (own) return own;
  if (state.done) return [{ style: "route-final", label: exact ? "Najkraća ruta" : "Nađena ruta" }];
  return module.legend ?? [];
}

// Ivice okvira pseudokoda iza kojih ima još linija: "", "top", "bottom" ili "both".
// Na tim ivicama tekst blijedi, pa presječena linija ne izgleda kao greška.
export function fadeEdges(scrollTop, viewHeight, contentHeight) {
  if (!(viewHeight > 0)) return "";
  const top = scrollTop >= 1;
  const bottom = contentHeight - viewHeight - scrollTop >= 1;
  return top && bottom ? "both" : top ? "top" : bottom ? "bottom" : "";
}

// Skrol okvira pseudokoda tako da istaknuta linija bude vidljiva; ne dira ga dok jeste.
// `stops` su vrhovi linija: skrol staje na jednom od njih, da gornja linija ne bude presječena.
export function scrollToShow(top, height, scrollTop, viewHeight, margin = CODE_MARGIN, stops = null) {
  if (!(viewHeight > 0)) return scrollTop;
  const up = top - margin < scrollTop;
  if (!up && top + height + margin <= scrollTop + viewHeight) return scrollTop;
  const next = up ? Math.max(0, top - margin) : top + height + margin - viewHeight;
  if (!stops || next === 0) return next;
  let stop = up ? 0 : top;
  for (const line of stops) {
    if (up ? line <= next && line > stop : line >= next && line < stop) stop = line;
  }
  return stop;
}
const ROLL_MS = 300; // cifre u statistici

// Tekst koji je broj u našem zapisu (razmak između hiljada, decimalni zarez).
const SHOWN_NUMBER = /^[−-]?(?:\d{1,3}(?:\u00a0\d{3})+|\d+)(?:,(\d+))?$/;

// Vrijednost statistike stiže kao tekst; ako je broj, odvrti se do njega.
function rollText(motion, el, text, duration) {
  const match = SHOWN_NUMBER.exec(text);
  if (!match) return motion.unroll(el, text);
  const decimals = match[1]?.length ?? 0;
  const value = Number(text.replace(/\u00a0/g, "").replace("−", "-").replace(",", "."));
  const format = (x) => (x === value ? text : decimals ? formatNum(x, decimals) : formatInt(Math.round(x)));
  return motion.roll(el, value, { format, duration });
}

// Napomena ispod kontrola u bloku „Podešavanja”; prazna kad nema šta da se doda.
export function settingsNote(algo) {
  const table = LIMITS.held_karp.fullUpTo;
  const notes = {
    two_opt:
      "Simulirano kaljenje ovdje nudi početnu temperaturu i hlađenje, a kolonija mrava broj mrava i isparavanje; oba imaju dugme za novo sjeme.",
    held_karp: `Do ${table} gradova prikazuje se cijela tabela stanja, a iznad toga nekoliko podskupova oko stanja koje se upravo računa. Od ${heldKarpSampledFrom()} gradova stanja je previše da bi se sva prikazala, pa stiže njihov uzorak i prikazuje se kao lista. Ruta se na kraju rekonstruiše granu po granu.`,
    brute_force: `Do ${LIMITS.brute_force.fullUpTo} gradova prikazuje se svaka ruta. Iznad toga se prikazuje uzorak ruta, a brojači i dalje broje sve.`,
    nearest_neighbor: "Obilazak uvijek kreće iz grada 0.",
    simulated_annealing:
      "Početna temperatura je faktor uz prosječnu dužinu grane (L2). Isto sjeme daje isti tok; novo sjeme daje drugi niz nasumičnih poteza.",
    ant_colony: "Isto sjeme daje isti tok; novo sjeme daje druge nasumične izbore mrava.",
  };
  return notes[algo] ?? "";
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

const citiesText = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
const speedText = (speed) => `${formatNum(speed, Number.isInteger(speed) ? 0 : 2)}×`;
const numericLabels = (n) => Array.from({ length: n }, (_, i) => String(i));

const pseudocodeCache = new Map();
// Linije pseudokoda: [{ id: "L5", text }]; uvlačenje se čuva (dva razmaka po nivou).
function loadPseudocode(algo) {
  if (!pseudocodeCache.has(algo)) {
    const url = new URL(`../../../pseudocode/${algo}.txt`, import.meta.url);
    const promise = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${algo}.txt: ${response.status}`);
        return response.text();
      })
      .then((text) =>
        text
          .split("\n")
          .filter((line) => line.trim() !== "")
          .map((line) => {
            const [id, ...rest] = line.split("\t");
            const body = rest.join("\t");
            const indent = body.length - body.trimStart().length;
            return { id, text: " ".repeat(Math.floor(indent / 2)) + body.trimStart() };
          }),
      );
    promise.catch(() => pseudocodeCache.delete(algo));
    pseudocodeCache.set(algo, promise);
  }
  return pseudocodeCache.get(algo);
}

export async function mount(el, app) {
  const body = el.querySelector(".section-body") ?? el;
  const { registry, engine, content, store, motion } = app;
  if (!registry) {
    body.append(h("p", { class: "notice", text: "Podaci stranice se nisu učitali, pa laboratorija ne radi." }));
    return;
  }
  const query = new URLSearchParams(location.search);
  const measureFps = query.get("fps") === "1";
  const auto = measureFps && registry.algorithms.some((a) => a.name === query.get("auto"))
    ? { algo: query.get("auto"), n: Number(query.get("n")) || 24, speed: Number(query.get("speed")) || 1 }
    : null;
  const infoOf = (name) => registry.algorithms.find((a) => a.name === name);

  // ── Stanje sekcije ────────────────────────────────────────────────────────
  let points = [];
  let labels = [];
  let baseView = WORLD_VIEW;
  let preset = null;
  let seed = 1;
  let algo = auto?.algo ?? "two_opt";
  const values = new Map(); // algoritam → vrijednosti kontrola koje je posjetilac mijenjao
  let speed = auto?.speed ?? 1;
  let current = null; // { module, state, ctx } pripremljenog pokretanja
  let run = null;
  let player = null;
  let total = null;
  let token = 0; // raste pri svakoj pripremi; stari odgovori se odbacuju
  let dirty = true;
  let fxStart = 0;
  let instant = false;
  let drag = null;
  let autoPlay = Boolean(auto);
  let frames = [];
  let codeLines = [];
  let activeLine = null;
  let ghost = null; // { points, group, style, pair, t, anim }: ruta prethodnog algoritma
  let markerAt = null; // { y, h } istaknute linije pseudokoda
  let markerAnim = null;
  let whatAnim = null;
  let whatSince = -Infinity; // kad je opis koraka posljednji put promijenjen
  let idleCells = null; // statistika dok algoritam ne radi
  let legendKey = null;
  let picked = -1; // grad čija je oznaka istaknuta dodirom
  let hovered = -1; // grad pod pokazivačem miša
  const coarse = coarsePointer();
  const smallScreen = typeof matchMedia === "function" ? matchMedia(SMALL_SCREEN) : null;

  // ── Elementi ──────────────────────────────────────────────────────────────
  const presetButtons = new Map();
  const segment = h("div", { class: "segment", role: "group", "aria-label": "Raspored gradova" });
  for (const { key, label } of PRESETS) {
    const button = h("button", { type: "button", text: label, onclick: () => choosePreset(key) });
    presetButtons.set(key, button);
    segment.append(button);
  }
  const countEl = h("span", { class: "lab-count mono" });
  const hintEl = h("span", { class: "lab-hint" });
  const clearBtn = h("button", { class: "btn-secondary", type: "button", onclick: () => setPoints([], [], viewFor(worldWidth()), null) }, icon("trash-2"), "Obriši sve");
  const toolbar = h("div", { class: "lab-toolbar" }, segment, countEl, hintEl, clearBtn);

  const chips = new Map();
  const algoBar = h("div", { class: "lab-algos" });
  for (const group of GROUPS) {
    const members = registry.algorithms.filter((a) => a.group === group.key);
    if (members.length === 0) continue;
    const row = h("div", { class: "lab-chips" });
    for (const info of members) {
      const limit = h("span", { class: "chip-limit" });
      const chip = h("button", { class: "chip", type: "button", onclick: () => chooseAlgo(info.name) }, h("span", { text: info.title }), limit);
      chips.set(info.name, { chip, limit });
      row.append(chip);
    }
    algoBar.append(
      h("div", { class: "lab-group", "data-group": group.key },
        h("div", { class: "lab-group-title" }, groupMark(group.key, 9), h("span", { text: group.short })),
        row),
    );
  }

  // Na telefonu devet čipova ne staje iznad platna, pa izbor ide kroz pravi <select>
  // sa istim grupama; ime i grupa se crtaju preko njega, kao na mapi.
  const algoSelect = h("select", { "aria-label": "Algoritam", onchange: (event) => chooseAlgo(event.target.value) });
  const algoOptions = new Map();
  for (const group of GROUPS) {
    const members = registry.algorithms.filter((a) => a.group === group.key);
    if (members.length === 0) continue;
    const optgroup = h("optgroup", { label: group.title });
    for (const info of members) {
      const option = new Option(info.title, info.name);
      algoOptions.set(info.name, option);
      optgroup.append(option);
    }
    algoSelect.append(optgroup);
  }
  const pickMark = h("span", { class: "map-algo-mark" });
  const pickName = h("strong");
  const pickNote = h("span", { class: "map-algo-note" });
  const algoPick = h("div", { class: "lab-algo-pick" },
    h("span", { class: "select map-select map-algo" }, pickMark, algoSelect,
      h("span", { class: "map-algo-text", "aria-hidden": "true" }, pickName, pickNote), icon("chevron-down")));

  const canvas = h("canvas", { "aria-label": "Platno sa gradovima" });
  const captionMark = h("span");
  const captionTitle = h("strong");
  const captionText = h("span");
  const captionEl = h("div", { class: "lab-caption" }, captionMark, captionTitle, captionText);
  const legendEl = h("ul", { class: "lab-legend" });
  const canvasBox = h("div", { class: "panel lab-canvas" }, canvas, captionEl, legendEl);
  const asideEl = h("div", { class: "panel lab-aside", hidden: true });
  const stageRow = h("div", { class: "lab-stage" }, canvasBox, asideEl);

  const restartBtn = h("button", { class: "btn-icon", type: "button", "aria-label": "Ponovo", title: "Ponovo", onclick: () => prepare() }, icon("rotate-ccw"));
  const playIcon = h("span", { class: "lab-play-icon" }, icon("play"));
  const playLabel = h("span", { text: "Pusti" });
  const playBtn = h("button", { class: "btn-primary lab-play", type: "button", onclick: togglePlay }, playIcon, playLabel);
  const stepBtn = h("button", { class: "btn-icon", type: "button", "aria-label": "Korak naprijed", title: "Korak naprijed", onclick: () => player?.stepOnce() }, icon("step-forward"));
  const speedInput = h("input", { type: "range", min: "0", max: String(SPEEDS.length - 1), step: "1", "aria-label": "Brzina" });
  const speedValue = h("span", { class: "slider-value" });
  const speedBox = h("label", { class: "slider lab-speed" }, h("span", { text: "Brzina" }), speedInput, speedValue);
  const progressValue = h("span", { class: "mono lab-progress-value" });
  const progressFill = h("span", { class: "lab-progress-fill" });
  const progressBox = h("div", { class: "lab-progress" },
    h("div", { class: "lab-progress-head" }, h("span", { class: "eyebrow", text: "Korak" }), progressValue),
    h("div", { class: "lab-progress-bar" }, progressFill));
  const controls = h("div", { class: "lab-controls" }, restartBtn, playBtn, stepBtn, speedBox, progressBox);

  const statCells = Array.from({ length: 4 }, () => {
    const label = h("span", { class: "eyebrow" });
    const value = h("span", { class: "stat-value" });
    const note = h("span", { class: "stat-note" });
    return { label, value, note, chars: 0, root: h("div", { class: "stat" }, label, value, note) };
  });
  const statsEl = h("div", { class: "stats lab-stats" }, ...statCells.map((cell) => cell.root));

  const whatTitle = h("p", { class: "lab-what-title" });
  const whatDetail = h("p", { class: "lab-what-detail" });
  const whatAction = h("div", { class: "lab-what-action", hidden: true });
  const whatPanel = h("div", { class: "panel lab-what", "aria-live": "polite" }, h("p", { class: "eyebrow", text: "Šta se sada dešava" }), whatTitle, whatDetail, whatAction);

  const purposeBody = h("div", { class: "lab-purpose-body" });
  const purposePanel = h("div", { class: "panel lab-purpose" }, purposeBody);

  const codePath = h("span", { class: "lab-code-path mono" });
  const codeEl = h("div", { class: "code lab-code" });
  const codeMarker = h("div", { class: "code-line is-active lab-code-marker", "aria-hidden": "true", hidden: true });
  const codePanel = h("div", { class: "panel lab-code-panel" }, h("div", { class: "lab-panel-head" }, h("span", { class: "eyebrow", text: "Pseudokod" }), codePath), codeEl);

  const settingsBody = h("div", { class: "lab-settings-body" });
  const settingsNoteEl = h("p", { class: "lab-note" });
  const settingsPanel = h("div", { class: "panel lab-settings" }, h("p", { class: "eyebrow", text: "Podešavanja" }), settingsBody, settingsNoteEl);

  const work = h("div", { class: "lab-work" },
    h("div", { class: "lab-col" }, stageRow, controls, statsEl),
    h("div", { class: "lab-col lab-side" }, whatPanel, codePanel, settingsPanel));
  // Tekst o primjeni je ispod radnog dijela: njegova visina zavisi od algoritma,
  // pa tu ne pomjera platno ni kontrole.
  body.replaceChildren(toolbar, algoBar, algoPick, work, purposePanel);

  const stage = createStage(canvas);
  // Širina svijeta za gotove rasporede: 1,6 na računaru, po obliku platna na manjem ekranu.
  function worldWidth() {
    stage.resize();
    return worldWidthFor({ width: stage.width, height: stage.height, pad: stage.pad, adaptive: Boolean(smallScreen?.matches) });
  }

  // ── Prikaz ────────────────────────────────────────────────────────────────
  function setWhat(title, detail = "", action = null, fade = false) {
    if (title !== whatTitle.textContent) {
      const now = performance.now();
      const show = (t) => {
        const opacity = t >= 1 ? "" : String(0.25 + 0.75 * t);
        whatTitle.style.opacity = opacity;
        whatDetail.style.opacity = opacity;
      };
      // Prekinuto pretapanje ne smije ostaviti tekst poluproziran.
      whatAnim?.cancel();
      whatAnim = null;
      if (fade && fadesText({ instant, shownMs: now - whatSince })) whatAnim = motion.tween(WHAT_MS, show, { ease: "linear" });
      else show(1);
      whatSince = now;
    }
    whatTitle.textContent = title;
    whatDetail.textContent = detail;
    whatAction.hidden = !action;
    whatAction.replaceChildren(...(action ? [action] : []));
  }

  function renderToolbar() {
    for (const [key, button] of presetButtons) button.setAttribute("aria-pressed", String(key === preset));
    countEl.textContent = citiesText(points.length);
    hintEl.textContent = hintText({ count: points.length, coarse });
    clearBtn.disabled = points.length === 0;
    for (const [name, { chip, limit }] of chips) {
      const off = !canRun(name, points.length);
      chip.classList.toggle("is-disabled", off);
      chip.classList.toggle("is-selected", name === algo);
      chip.setAttribute("aria-pressed", String(name === algo));
      limit.textContent = off ? `≤ ${maxCities(name)}` : "";
      limit.hidden = !off;
      algoOptions.get(name).textContent = off ? `${infoOf(name).title} (do ${maxCities(name)} gradova)` : infoOf(name).title;
    }
    const info = infoOf(algo);
    algoSelect.value = algo;
    pickMark.replaceChildren(groupMark(info.group, 10));
    pickName.textContent = info.title;
    pickNote.textContent = GROUPS.find((group) => group.key === info.group)?.short ?? "";
  }

  function renderAlgo() {
    const info = infoOf(algo);
    const module = moduleFor(algo);
    work.dataset.group = info.group;
    stage.group = info.group;
    captionMark.className = "mark";
    captionMark.dataset.group = info.group;
    captionTitle.textContent = info.title;
    captionText.textContent = "";
    renderLegend();
    renderPurpose(info);
    renderCode();
    renderSettings(info);
  }

  function renderLegend() {
    const items = legendItems(current?.module, current?.state, infoOf(algo).exact);
    const key = JSON.stringify(items);
    if (key === legendKey) return;
    legendKey = key;
    legendEl.hidden = items.length === 0;
    legendEl.replaceChildren(
      ...items.map((item) =>
        h("li", {}, h("span", { class: "lab-legend-line", "data-style": item.style }), h("span", { text: item.label }))),
    );
  }

  function renderPurpose(info) {
    purposeBody.replaceChildren();
    if (!content) {
      purposeBody.append(h("p", { text: "Tekst o primjeni se nije učitao." }));
      return;
    }
    let entry;
    try {
      entry = purposeFor(content, info.name);
    } catch {
      return;
    }
    const use = h("p", { text: `${entry.use} ` });
    use.append(renderRefs(content, entry.sources.map((source) => source.id)));
    const list = h("dl", { class: "lab-structures" });
    const text = h("div", { class: "lab-purpose-text" }, h("p", { class: "eyebrow", text: "Čemu služi i gdje se koristi" }), h("p", { text: entry.purpose }), use);
    for (const structure of entry.structures) {
      const text = h("dd", { text: structure.why });
      for (const example of structure.in_practice) {
        const line = h("span", { text: ` ${example.text} ` });
        line.append(renderRefs(content, example.sources));
        text.append(line);
      }
      list.append(h("div", {}, h("dt", { class: "mono", text: structure.name }), text));
    }
    purposeBody.append(
      text,
      h("div", { class: "lab-purpose-structures" }, h("p", { class: "eyebrow", text: "Strukture podataka" }), list),
    );
  }

  function renderCode() {
    const wanted = algo;
    codePath.textContent = `pseudocode/${algo}.txt`;
    codeEl.replaceChildren(codeMarker);
    codeEl.scrollTop = 0;
    codeMarker.hidden = true;
    markerAt = null;
    codeLines = [];
    activeLine = null;
    loadPseudocode(algo).then(
      (lines) => {
        if (wanted !== algo) return;
        codeLines = lines.map((line) => {
          const row = h("div", { class: "code-line" }, h("span", { class: "code-no", text: line.id }), h("span", { class: "code-text", text: line.text }));
          codeEl.append(row);
          return { id: line.id, row };
        });
        activeLine = undefined;
        markLine(current?.state.step?.line ?? null);
        fadeCode();
      },
      () => {
        if (wanted === algo) codeEl.append(h("p", { class: "lab-note", text: "Pseudokod se nije učitao." }));
      },
    );
  }

  function fadeCode() {
    const edges = fadeEdges(codeEl.scrollTop, codeEl.clientHeight, codeEl.scrollHeight);
    if (codeEl.dataset.fade !== edges) codeEl.dataset.fade = edges;
  }
  codeEl.addEventListener("scroll", fadeCode, { passive: true });

  function markLine(id) {
    if (id === activeLine) return;
    activeLine = id;
    let row = null;
    for (const line of codeLines) {
      const on = line.id === id;
      line.row.classList.toggle("is-active", on);
      if (on) row = line.row;
    }
    // Podloga istaknute linije klizi na novu liniju.
    markerAnim?.cancel();
    codeMarker.hidden = !row;
    if (!row) {
      markerAt = null;
      return;
    }
    const to = { y: row.offsetTop, h: row.offsetHeight };
    // Pseudokod duži od okvira skroluje u svom okviru, toliko da se linija vidi.
    const tops = codeLines.map((line) => line.row.offsetTop);
    const scrollTop = scrollToShow(to.y, to.h, codeEl.scrollTop, codeEl.clientHeight, CODE_MARGIN, tops);
    if (scrollTop !== codeEl.scrollTop) codeEl.scrollTop = scrollTop;
    fadeCode();
    const from = markerAt ?? to;
    const place = (t) => {
      markerAt = { y: from.y + (to.y - from.y) * t, h: from.h + (to.h - from.h) * t };
      codeMarker.style.transform = `translateY(${markerAt.y}px)`;
      codeMarker.style.height = `${markerAt.h}px`;
    };
    markerAnim = motion.tween(instant || from === to ? 0 : LINE_MS, place);
  }

  function controlValues() {
    const stored = values.get(algo) ?? {};
    return paramControls(algo, points.length, registry.defaults).map((control) => {
      let value = stored[control.key] ?? control.value;
      if (control.type === "range") value = Math.min(control.max, Math.max(control.min, value));
      return { ...control, value };
    });
  }

  function setValue(key, value) {
    values.set(algo, { ...(values.get(algo) ?? {}), [key]: value });
    renderSettings(infoOf(algo));
    prepare();
  }

  function renderSettings(info) {
    const list = controlValues();
    settingsBody.replaceChildren();
    if (list.length === 0) {
      settingsBody.append(h("p", { class: "lab-settings-none", text: `${info.title} nema parametara.` }));
    }
    for (const control of list) {
      if (control.type === "select") {
        const select = h("select", { "aria-label": control.label, onchange: (event) => setValue(control.key, event.target.value) });
        for (const option of control.options) select.add(new Option(option.label, option.value));
        select.value = control.value;
        settingsBody.append(h("div", { class: "lab-setting" }, h("span", { text: control.label }), h("span", { class: "select" }, select, icon("chevron-down"))));
      } else if (control.type === "range") {
        const valueEl = h("span", { class: "slider-value", text: formatNum(control.value, control.decimals) });
        const input = h("input", { type: "range", min: control.min, max: control.max, step: control.step, "aria-label": control.label });
        input.value = String(control.value);
        const fill = () => input.style.setProperty("--fill", `${((Number(input.value) - control.min) / (control.max - control.min)) * 100}%`);
        fill();
        input.addEventListener("input", () => {
          valueEl.textContent = formatNum(Number(input.value), control.decimals);
          fill();
        });
        // Novo pokretanje tek kad se klizač pusti.
        input.addEventListener("change", () => setValue(control.key, Number(input.value)));
        settingsBody.append(h("div", { class: "lab-setting" }, h("span", { text: control.label }), h("span", { class: "slider" }, input, valueEl)));
      } else {
        settingsBody.append(
          h("div", { class: "lab-setting" },
            h("span", { class: "mono", text: `sjeme ${formatInt(control.value)}` }),
            h("button", { class: "btn-secondary", type: "button", text: control.label, onclick: () => setValue("seed", control.value + 1) })),
        );
      }
    }
    const note = settingsNote(algo);
    settingsNoteEl.textContent = note;
    settingsNoteEl.hidden = note === "";
  }

  function renderStats() {
    const cells = current ? current.module.stats(current.state) : idleCells;
    // Cifre se odvrte; što su koraci brži, to kraće, a iznad 8× se upisuju odmah.
    const duration = instant ? 0 : Math.min(ROLL_MS, ROLL_MS / speed);
    statCells.forEach((cell, i) => {
      cell.label.textContent = cells?.[i].label ?? "";
      const value = cells?.[i].value ?? "–";
      // Duga vrijednost dobija manja slova (CSS računa iz broja znakova), da ostane u jednom redu.
      if (cell.chars !== value.length) {
        cell.chars = value.length;
        cell.value.style.setProperty("--chars", String(value.length));
      }
      rollText(motion, cell.value, value, duration);
      // Red napomene postoji i kad je prazan, da nazivi i vrijednosti stoje u istoj visini.
      cell.note.textContent = cells?.[i].note ?? "";
    });
  }

  function renderProgress() {
    const index = player?.index ?? 0;
    progressValue.textContent = total ? `${formatInt(index)} / ${formatInt(total.steps)}` : formatInt(index);
    const share = total && total.steps > 0 ? Math.min(1, index / total.steps) : 0;
    progressFill.style.width = `${share * 100}%`;
  }

  function renderStep() {
    if (!current) return;
    const { module, state } = current;
    const text = module.describe(state, state.step);
    setWhat(text.title, text.detail, null, !instant);
    captionText.textContent = module.caption(state);
    markLine(state.step?.line ?? null);
    renderStats();
    renderProgress();
    renderLegend();
    if (!asideEl.hidden) module.aside.update(asideEl, state);
    dirty = true;
  }

  function renderControls() {
    const state = player?.state;
    const playing = state === "playing" || state === "waiting";
    playBtn.disabled = !player || state === "error";
    stepBtn.disabled = !player || playing || state === "done" || state === "error";
    restartBtn.disabled = !player;
    speedInput.disabled = !player;
    playLabel.textContent = playing ? "Pauza" : "Pusti";
    playIcon.replaceChildren(icon(playing ? "pause" : "play"));
  }

  function renderSpeed() {
    const index = SPEEDS.reduce((best, value, i) => (Math.abs(value - speed) < Math.abs(SPEEDS[best] - speed) ? i : best), 0);
    speedInput.value = String(index);
    speedInput.style.setProperty("--fill", `${(index / (SPEEDS.length - 1)) * 100}%`);
    speedValue.textContent = speedText(speed);
  }

  // Platno se dijeli kad modul crta tabelu; tada se pogled uklapa oko gradova.
  function layoutStage(withTable) {
    stageRow.classList.toggle("is-split", withTable);
    asideEl.hidden = !withTable;
    stage.resize();
    stage.bigLabels = preset === "school";
    const aspect = stage.width > 0 && stage.height > 0 ? stage.width / stage.height : 1.6;
    stage.setView(withTable ? fitView(points, aspect, 0.2) : baseView);
    stage.setPoints(points, labels);
    dirty = true;
  }

  function draw(now) {
    stage.resize();
    stage.clear();
    stage.grid();
    if (ghost?.pair) {
      // Stara ruta prelazi u početnu rutu novog algoritma; boja i debljina se pretapaju.
      const line = lerpRoute(ghost.pair, ghost.t);
      stage.withAlpha(1 - ghost.t, () => stage.polyline(line, ghost.style, { closed: true, group: ghost.group }));
      stage.withAlpha(ghost.t, () => stage.polyline(line, "route", { closed: true }));
      stage.cities({});
      stage.labels({});
      return;
    }
    if (ghost) stage.withAlpha(1 - ghost.t, () => stage.polyline(ghost.points, ghost.style, { closed: true, group: ghost.group }));
    if (current) {
      const duration = FX_MS[current.state.step?.type] ?? FX_DEFAULT_MS;
      const t = motion?.reduced ? 1 : Math.min(1, (now - fxStart) / duration);
      current.module.draw(stage, current.state, { t, instant });
      if (!instant && t < 1) dirty = true;
    } else {
      stage.cities({});
      stage.labels({});
    }
  }

  // ── Pokretanje ────────────────────────────────────────────────────────────
  function drop() {
    player?.destroy();
    run?.cancel();
    player = null;
    run = null;
    total = null;
    current = null;
    frames = [];
  }

  function dropGhost() {
    ghost?.anim?.cancel();
    ghost = null;
    dirty = true;
  }

  // Ruta prethodnog algoritma ostaje na platnu dok se novi ne pripremi.
  function keepGhost() {
    const best = current?.state.best;
    if (motion.reduced || !motion.gsap) return dropGhost();
    if (!(best?.order?.length > 1)) return undefined;
    ghost?.anim?.cancel();
    ghost = {
      points: best.order.map((i) => points[i]),
      group: stage.group,
      style: current.state.done ? "route-final" : "accent",
      pair: null, t: 0, anim: null,
    };
    return undefined;
  }

  // 2-opt kreće od gotove rute, pa stara ruta prelazi u nju; inače stara izblijedi.
  function releaseGhost(initialOrder) {
    const mine = ghost;
    if (!mine || mine.anim) return;
    const morph = algo === "two_opt" && initialOrder?.length > 1;
    if (morph) mine.pair = pairRoutes(mine.points, initialOrder.map((i) => points[i]), morphSamples(points.length));
    mine.anim = motion.tween(morph ? ALGO_MS : FADE_MS, (t) => {
      mine.t = t;
      dirty = true;
    }, {
      ease: morph ? "inOut" : "out",
      onDone() {
        if (ghost === mine) ghost = null;
        dirty = true;
      },
    });
  }

  function idle(title, detail = "", action = null) {
    dropGhost();
    const n = points.length;
    idleCells = idleStats(moduleFor(algo), {
      n, points, labels, metric: "euclid", params: {}, compact: false, initialOrder: null, dist: euclid(points),
    });
    renderLegend();
    layoutStage(false);
    setWhat(title, detail, action);
    captionText.textContent = "";
    markLine(null);
    renderStats();
    renderProgress();
    renderControls();
  }

  async function prepare() {
    token += 1;
    const mine = token;
    drop();
    renderToolbar();
    const info = infoOf(algo);
    const n = points.length;
    const plan = runPlan(algo, n, info.title);
    if (plan.kind === "empty") return idle(hintText({ count: 0, coarse }));
    if (plan.kind === "excluded") {
      return idle(plan.message.title, `${plan.message.detail} ${plan.message.hint}`);
    }
    const module = moduleFor(algo);
    if (!module) return idle(`Prikaz koraka za algoritam „${info.title}” još nije dodat.`);
    if (!engine) return idle("Ovaj browser ne može pokrenuti Python, pa laboratorija ne radi.");
    if (engine.state === "failed") {
      const retry = h("button", { class: "btn-secondary", type: "button", text: "Pokušaj ponovo", onclick: () => engine.retry() });
      return idle("Python se nije učitao.", engine.error ?? "", retry);
    }
    if (engine.state !== "ready") return idle("Učitavam Python…", "Algoritmi se izvršavaju u browseru; prvo učitavanje traje nekoliko sekundi.");

    const controlList = controlValues();
    const params = paramsFor(algo, n, Object.fromEntries(controlList.map((c) => [c.key, c.value])));
    try {
      let initialOrder = null;
      if (algo === "two_opt" && !params.initial) {
        initialOrder = (await engine.solve({ algo: "nearest_neighbor", points, minTotalMs: 0 })).order;
        if (mine !== token) return undefined;
      }
      const ctx = { n, points, labels, metric: "euclid", params, compact: false, initialOrder, dist: euclid(points) };
      const state = module.init(ctx);
      const started = await engine.startRun({ algo, points, metric: "euclid", detail: plan.detail, params });
      if (mine !== token) {
        started.cancel();
        return undefined;
      }
      run = started;
      current = { module, state, ctx };
      releaseGhost(initialOrder ?? params.initial ?? null);
      const withTable = Boolean(module.aside) && (module.hasTable?.(ctx) ?? true);
      layoutStage(withTable);
      if (withTable) module.aside.mount(asideEl, state);
      started.total.then((value) => {
        if (mine !== token) return;
        total = value;
        renderProgress();
      });
      player = createPlayer({
        run: started,
        weight: (step) => module.pace[step.type] ?? 1,
        onSteps(steps, meta) {
          if (mine !== token) return;
          for (const step of steps) module.apply(state, step);
          instant = meta.instant;
          if (ghost?.pair) dropGhost(); // koraci su krenuli; morf im ne smije zakloniti platno
          fxStart = performance.now();
          renderStep();
        },
        onState(next) {
          if (mine !== token) return;
          renderControls();
          if (next === "done" && measureFps) sendFps();
        },
        onError(error) {
          if (mine !== token) return;
          fail(error);
        },
      });
      player.setSpeed(speed);
      renderStep();
      renderControls();
      if (autoPlay) {
        autoPlay = false;
        player.play();
      }
    } catch (error) {
      if (mine === token) fail(error);
    }
    return undefined;
  }

  // Greška u Pythonu: pokretanje se odbacuje, motor ostaje.
  function fail(error) {
    if (error?.kind === "cancelled" || error?.kind === "aborted") return;
    if (error?.kind === "init") return; // stanje motora javlja onState
    drop();
    idle(error?.kind === "python" ? `Greška u Pythonu: ${error.message}` : `Greška: ${error?.message ?? error}`,
      "Pokretanje je odbačeno. Promijeni gradove, algoritam ili podešavanja i pokušaj ponovo.");
  }

  function togglePlay() {
    if (!player) return;
    if (player.state === "playing" || player.state === "waiting") player.pause();
    else if (player.state === "done") {
      autoPlay = true;
      prepare();
    } else player.play();
  }

  function sendFps() {
    const sample = frames.filter((dt) => dt > 0).sort((a, b) => a - b);
    if (sample.length === 0) return;
    const mean = sample.reduce((sum, dt) => sum + dt, 0) / sample.length;
    const slow = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.95))];
    report("fps", { algo, n: points.length, speed, frames: sample.length, avg: 1000 / mean, p5: 1000 / slow });
  }

  // ── Gradovi ───────────────────────────────────────────────────────────────
  function setPoints(nextPoints, nextLabels, view, nextPreset) {
    points = nextPoints;
    labels = nextLabels;
    baseView = view;
    preset = nextPreset;
    picked = -1;
    hovered = -1;
    stage.hover = -1;
    dropGhost();
    store?.set({ points, labels, view, metric: "euclid", preset });
    prepare();
  }

  function choosePreset(key) {
    const width = worldWidth();
    if (key === "school") {
      const school = schoolLayout(registry, width);
      return setPoints(school.points, school.labels, school.view, key);
    }
    let next;
    if (key === "random") {
      if (preset === "random") seed += 1;
      next = randomLayout(24, seed, width);
    } else if (key === "circle") next = circleLayout(12, width);
    else next = clusterLayout(30, seed, width);
    return setPoints(next, numericLabels(next.length), viewFor(width), key);
  }

  function chooseAlgo(name) {
    if (name === algo) return;
    keepGhost();
    algo = name;
    drop();
    renderAlgo();
    prepare();
  }

  const pointerPos = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  // Oznaka grada pod pokazivačem je istaknuta (i jedina vidljiva kad je gradova mnogo).
  // Prstom nema prelaska preko grada, pa oznaku ističe dodir na grad (i drži je dok
  // se isti grad ne dodirne ponovo).
  function showLabel() {
    const city = hovered >= 0 ? hovered : picked;
    if (stage.hover === city) return;
    stage.hover = city;
    dirty = true;
  }
  canvas.addEventListener("pointerleave", () => {
    if (drag) return;
    hovered = -1;
    showLabel();
  });

  // Platno pušta uspravno pomjeranje stranice (touch-action: pan-y), da ne zarobi
  // prst na telefonu. Kad dodir krene sa grada, stranica se ne pomjera: grad se vuče.
  canvas.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) return;
    const rect = canvas.getBoundingClientRect();
    const touch = event.touches[0];
    const hit = stage.hitCity(touch.clientX - rect.left, touch.clientY - rect.top, hitRadius("touch", 10));
    if (hit >= 0 && event.cancelable) event.preventDefault();
  }, { passive: false });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    const [px, py] = pointerPos(event);
    const hit = stage.hitCity(px, py, hitRadius(event.pointerType, 10));
    drag = {
      index: hit, startX: px, startY: py, moved: false,
      id: event.pointerId, slop: tapSlop(event.pointerType), touch: isCoarse(event.pointerType),
    };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // pokazivač koji browser ne prati (npr. sintetički događaj)
    }
    if (hit >= 0) player?.pause();
  });
  canvas.addEventListener("pointermove", (event) => {
    const [px, py] = pointerPos(event);
    if (!drag) {
      if (isCoarse(event.pointerType)) return;
      const hit = stage.hitCity(px, py, 10);
      canvas.style.cursor = hit >= 0 ? "grab" : "crosshair";
      hovered = hit;
      showLabel();
      return;
    }
    if (event.pointerId !== drag.id) return;
    if (Math.hypot(px - drag.startX, py - drag.startY) > drag.slop) drag.moved = true;
    if (drag.index < 0 || !drag.moved) return;
    canvas.style.cursor = "grabbing";
    if (drag.touch && picked !== drag.index) {
      picked = drag.index; // oznaka grada koji se vuče prstom ostaje vidljiva
      showLabel();
    }
    const x = Math.min(stage.width - 8, Math.max(8, px));
    const y = Math.min(stage.height - 8, Math.max(8, py));
    // Izmjena na mjestu: platno i stanje algoritma čitaju isti niz, pa grane prate grad.
    points[drag.index] = stage.toWorld(x, y);
    dirty = true;
  });
  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { index, moved, touch } = drag;
    drag = null;
    canvas.style.cursor = "";
    const moveCity = () => {
      // Novo pokretanje tek kad se grad pusti.
      setPoints(points.map((p) => [...p]), labels, baseView, null);
      if (touch) {
        picked = index;
        showLabel();
      }
    };
    if (event.type === "pointercancel") {
      if (index >= 0 && moved) moveCity();
      return;
    }
    if (index >= 0) {
      if (moved) moveCity();
      else if (touch) {
        picked = togglePick(picked, index);
        showLabel();
      }
      return;
    }
    if (moved) return;
    if (points.length >= MAX_CITIES) {
      renderToolbar();
      return;
    }
    const [px, py] = pointerPos(event);
    const next = [...points.map((p) => [...p]), stage.toWorld(px, py)];
    const view = points.length === 0 ? viewFor(worldWidth()) : baseView;
    setPoints(next, numericLabels(next.length), view, null);
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // Na manjem ekranu kontrole su zalijepljene za dno prozora dok se gleda platno;
  // liniju iznad sebe imaju samo tada (responsive.css).
  let stuckQueued = false;
  const checkStuck = () => {
    stuckQueued = false;
    const stuck = Boolean(smallScreen?.matches) && controls.getBoundingClientRect().bottom >= window.innerHeight - 1;
    controls.classList.toggle("is-stuck", stuck);
  };
  const queueStuck = () => {
    if (stuckQueued) return;
    stuckQueued = true;
    requestAnimationFrame(checkStuck);
  };
  window.addEventListener("scroll", queueStuck, { passive: true });
  window.addEventListener("resize", queueStuck);
  queueStuck();

  speedInput.addEventListener("input", () => {
    speed = SPEEDS[Number(speedInput.value)];
    player?.setSpeed(speed);
    renderSpeed();
  });

  // ── Petlja ────────────────────────────────────────────────────────────────
  let last = performance.now();
  function frame(now) {
    const dt = now - last;
    last = now;
    if (player) {
      if (measureFps && player.state === "playing") frames.push(dt);
      player.tick(dt);
    }
    if (dirty) {
      dirty = false;
      draw(now);
    }
    requestAnimationFrame(frame);
  }
  onThemeChange(() => {
    dirty = true;
  });
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      dirty = true;
    }).observe(canvas);
  }
  engine?.onState(() => prepare());

  renderAlgo();
  renderSpeed();
  if (auto) {
    const next = randomLayout(Math.min(Math.max(auto.n, 1), MAX_CITIES), seed);
    setPoints(next, numericLabels(next.length), WORLD_VIEW, "random");
  } else {
    choosePreset("random");
  }
  requestAnimationFrame(frame);
}
