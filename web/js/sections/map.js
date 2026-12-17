// Mapa: dostava po Crnoj Gori. Polazište i mjesta dostave biraju se na karti ili u
// spisku; ruta se računa nad vazdušnim udaljenostima (metrika "haversine").

import { renderRefs } from "../content.js";
import { formatInt, formatNum, formatPercent, plural } from "../format.js";
import { EARTH_RADIUS_KM, haversineKm, legs, makeProjection } from "../geo.js";
import { GROUPS, groupMark } from "../groups.js";
import { canRun, maxCities } from "../limits.js";
import { createPlayer } from "../player.js";
import { moduleFor } from "../render/algos/index.js";
import { overlapArea } from "../render/labels.js";
import { lerpRoute, morphSamples, pairRoutes } from "../render/morph.js";
import { createStage } from "../render/stage.js";
import { cssVar, onThemeChange } from "../theme.js";
import { hitRadius } from "../touch.js";
import { paramControls, paramsFor, runPlan } from "./lab.js";

const START_ORIGIN = "Podgorica";
const START_STOPS = [
  "Nikšić", "Pljevlja", "Bijelo Polje", "Cetinje", "Bar", "Herceg Novi",
  "Berane", "Budva", "Ulcinj", "Kotor", "Kolašin", "Žabljak",
];
const START_ALGO = "held_karp";
const COMPARE = ["nearest_neighbor", "two_opt"];
// Naziv stoji desno od tačke, osim za ove gradove.
const LABEL_LEFT = new Set(["Herceg Novi", "Kolašin", "Budva", "Plužine", "Danilovgrad", "Mojkovac"]);
const LABEL_TOP = new Set(["Tivat"]);
const DEBOUNCE_MS = 250;
const PLAY_SPEED = 180;
const MORPH_PLAY_SPEED = 1024;
const MORPH_MS = 500;
const DOT_MS = 150;
const BUDGET = 300;
const HIT_RADIUS = 12;
const GRID_DEG = 0.5;
const SCALE_KM = 50;
const KM_PER_DEG = (EARTH_RADIUS_KM * Math.PI) / 180;
const SEA = { text: "Jadransko more", lat: 42.07, lon: 18.5 };
// Prostor oko obrisa, u stepenima širine: mjesto za oznake mreže i razmjernik.
const MARGIN = { left: 0.1, right: 0.1, bottom: 0.14, top: 0.06 };
const SVG_NS = "http://www.w3.org/2000/svg";

// Natpis uz ime algoritma u izborniku: vrsta i, kad je manja od broja gradova na
// mapi, granica iz limits.js („tačan, do 19 gradova”).
export function algoNote(info, cityCount) {
  const parts = [info.exact ? "tačan" : "približan"];
  if (info.randomized) parts.push("sa slučajnošću");
  const max = maxCities(info.name);
  if (max < cityCount) parts.push(`do ${formatInt(max)} gradova`);
  return parts.join(", ");
}

// Strana tačke na kojoj stoji naziv grada. `home` je strana iz dizajna; kad naziv
// tamo izlazi iz karte širine `canvas`, desni prelazi lijevo, a inače ide ispod tačke. Nazivi iznad i ispod tačke ostaju gdje jesu.
const LABEL_GAP = 14;
const LABEL_EDGE = 4;
export function labelSide({ home, x, width, canvas }) {
  if (home !== "left" && home !== "right") return home;
  const fits = {
    left: x - LABEL_GAP - width >= LABEL_EDGE,
    right: x + LABEL_GAP + width <= canvas - LABEL_EDGE,
  };
  if (fits[home]) return home;
  // Naziv lijevo od tačke koji ne stane ide ispod nje, kao u rasporedu za računar na 1280 px.
  return home === "right" && fits.left ? "left" : "bottom";
}
// Pravougaonik naziva na datoj strani tačke (isti razmaci kao .map-label u CSS-u).
function labelBox({ x, y, width: w, height: h }, side) {
  if (side === "right") return [x + 10, y - h / 2, x + 10 + w, y + h / 2];
  if (side === "left") return [x - 10 - w, y - h / 2, x - 10, y + h / 2];
  if (side === "top") return [x - w / 2, y - 8 - h, x + w / 2, y - 8];
  return [x - w / 2, y + 8, x + w / 2, y + 8 + h];
}

// Strane naziva na uskoj karti, gdje su gradovi zbijeni: redom kojim su zadati
// (polazište prvo), svaki naziv ide na prvu stranu na kojoj ne izlazi iz karte i ne
// prekriva već postavljen naziv ni tuđu tačku; strana iz dizajna se proba prva.
// `items` su { x, y, width, height, home }; `avoid` su pravougaonici natpisa nacrtanih
// na platnu (oznake paralela i meridijana), koje naziv ne treba da prekrije. Vraća niz strana.
const SIDES = ["right", "left", "bottom", "top"];
export function placeMapLabels(items, canvas, avoid = []) {
  const dots = items.map(({ x, y }) => [x - 6, y - 6, x + 6, y + 6]);
  const placed = [];
  return items.map((item, i) => {
    let best = item.home;
    let bestCost = Infinity;
    for (const side of [item.home, ...SIDES.filter((other) => other !== item.home)]) {
      const box = labelBox(item, side);
      let cost = 0;
      if (box[0] < LABEL_EDGE || box[2] > canvas.width - LABEL_EDGE || box[1] < LABEL_EDGE || box[3] > canvas.height - LABEL_EDGE) cost += 1e6;
      for (const other of placed) cost += 4 * overlapArea(box, other);
      for (const other of avoid) cost += 2 * overlapArea(box, other);
      dots.forEach((dot, j) => {
        if (j !== i) cost += overlapArea(box, dot);
      });
      if (cost < bestCost) {
        best = side;
        bestCost = cost;
        if (cost === 0) break;
      }
    }
    placed.push(labelBox(item, best));
    return best;
  });
}

// Ispod ove širine karte vide se samo nazivi izabranih mjesta: svih dvadeset ne
// staje bez preklapanja, a ostala su u spisku ispod karte.
const COMPACT_MAP_PX = 560;
// Niska karta (položen telefon) ima istu razmjeru kao uska, ma koliko bila široka.
const COMPACT_MAP_LOW_PX = 480;
export function isCompactMap(width, height) {
  return width < COMPACT_MAP_PX || height < COMPACT_MAP_LOW_PX;
}
const ATTRIBUTION =
  "Obris: Natural Earth (javno vlasništvo). Koordinate gradova: © OpenStreetMap contributors (ODbL). " +
  "Projekcija je ravnougaona, sa ispravkom po geografskoj širini.";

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

async function loadJson(name) {
  const response = await fetch(new URL(`../../data/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

const citiesText = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
const km = (value) => formatNum(value, 1);
// „43° N”, „19,5° E”
const degrees = (value, letter) => `${formatNum(value, Number.isInteger(value) ? 0 : 1)}° ${letter}`;

export async function mount(el, app) {
  const body = el.querySelector(".section-body") ?? el;
  const { registry, engine, content, motion } = app;
  let data;
  try {
    if (!registry) throw new Error("registry.json");
    const [outline, cityData] = await Promise.all([loadJson("montenegro.json"), loadJson("cities.json")]);
    data = { outline, cities: cityData.cities };
  } catch (error) {
    console.error("podaci mape se nisu učitali", error);
    body.replaceChildren(h("p", { class: "notice", text: "Podaci mape se nisu učitali, pa mapa ne radi." }));
    return;
  }
  const { outline, cities } = data;
  const infoOf = (name) => registry.algorithms.find((a) => a.name === name);
  const projection = makeProjection(outline.bbox);
  const world = cities.map((city) => projection.toXY(city.lat, city.lon));
  const rings = outline.rings.map((ring) => ring.map(([lon, lat]) => projection.toXY(lat, lon)));
  const [lonMin, latMin, lonMax, latMax] = outline.bbox;
  const corner = projection.toXY(latMax, lonMax);
  const view = {
    xmin: -MARGIN.left,
    xmax: corner[0] + MARGIN.right,
    ymin: -MARGIN.bottom,
    ymax: corner[1] + MARGIN.top,
  };

  // ── Stanje sekcije ────────────────────────────────────────────────────────
  let origin = Math.max(0, cities.findIndex((city) => city.name === START_ORIGIN));
  const stops = new Set(
    START_STOPS.map((name) => cities.findIndex((city) => city.name === name)).filter((i) => i >= 0 && i !== origin),
  );
  let algo = infoOf(START_ALGO) ? START_ALGO : registry.algorithms[0].name;
  let chosen = [origin]; // indeksi gradova u pokretanju; polazište je grad 0
  let current = null; // { module, state } pokretanja koje se crta
  let finalOrder = null; // ruta kad modul za crtanje ne postoji
  let run = null;
  let player = null;
  let token = 0; // raste pri svakoj promjeni; stari odgovori se odbacuju
  let timer = null;
  let finished = false;
  let dirty = true;
  const dots = new Map(); // grad → { s, anim }: koliko je tačka popunjena dok raste (0 do 1)
  let ghost = null; // { points, group, pair, t, anim }: stara ruta koja prelazi u novu
  let placed = false; // nazivi gradova su postavljeni za trenutni izbor i veličinu karte
  let pointerType = "mouse"; // vrsta posljednjeg pokazivača na karti (prst ima veću metu)

  // ── Elementi ──────────────────────────────────────────────────────────────
  const canvas = h("canvas", { "aria-label": "Karta Crne Gore sa gradovima i rutom" });
  const labelEls = cities.map((city) => {
    const side = LABEL_TOP.has(city.name) ? "top" : LABEL_LEFT.has(city.name) ? "left" : "right";
    return h("span", { class: "map-label", "data-side": side, "data-home": side, text: city.name });
  });
  const mapBox = h("div", { class: "panel map-canvas" }, canvas, ...labelEls);

  const originSelect = h("select", { "aria-label": "Polazište" });
  cities.forEach((city, i) => originSelect.add(new Option(city.name, String(i))));
  const countEl = h("span", { class: "eyebrow" });
  const chipBox = h("div", { class: "map-chips" });
  const chips = cities.map((city, i) => {
    const mark = h("span", { class: "map-chip-check" }, icon("check"));
    return h("button", { class: "chip", type: "button", onclick: () => toggleStop(i) }, mark, h("span", { text: city.name }));
  });

  const algoMark = h("span", { class: "map-algo-mark" });
  // Izbornik ostaje pravi <select>; ime i natpis se crtaju preko njega.
  const algoName = h("strong");
  const algoNoteEl = h("span", { class: "map-algo-note" });
  const algoText = h("span", { class: "map-algo-text", "aria-hidden": "true" }, algoName, algoNoteEl);
  const algoSelect = h("select", { "aria-label": "Algoritam" });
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

  const resultTitle = h("p", { class: "eyebrow" });
  const kmValue = h("span", { class: "map-km-value mono", text: "–" });
  const messageTitle = h("p", { class: "map-message-title" });
  const messageDetail = h("p", { class: "map-message-detail" });
  const messageAction = h("div", { class: "map-message-action", hidden: true });
  const messageEl = h("div", { class: "map-message", "aria-live": "polite", hidden: true }, messageTitle, messageDetail, messageAction);
  const compareEl = h("div", { class: "map-compare" });
  const resultPanel = h("div", { class: "panel map-result" },
    resultTitle,
    h("p", { class: "map-km" }, kmValue, h("span", { class: "map-km-unit mono", text: "km" })),
    h("p", { class: "map-note", text: "Vazdušne udaljenosti, ne putne: stvarna vožnja je duža." }),
    messageEl,
    compareEl);

  const legsEl = h("ol", { class: "map-legs" });
  const legsBlock = h("div", { class: "map-block" },
    h("div", { class: "map-block-head" }, h("span", { class: "eyebrow", text: "Redosljed obilaska" }), h("span", { class: "eyebrow", text: "km" })),
    legsEl);

  const about = h("div", { class: "map-about" });
  const application = content?.problem?.applications?.find((item) => item.map);
  if (application) {
    const text = h("p", {}, h("strong", { text: `${application.name}. ` }), `${application.text} `);
    text.append(renderRefs(content, application.sources));
    about.append(text);
  }
  about.append(h("p", { class: "map-attribution", text: ATTRIBUTION }));

  const side = h("div", { class: "map-side" },
    h("div", { class: "map-block" },
      h("p", { class: "eyebrow", text: "Polazište" }),
      h("span", { class: "select map-select" }, originSelect, icon("chevron-down"))),
    h("div", { class: "map-block" },
      h("div", { class: "map-block-head" }, h("span", { class: "eyebrow", text: "Mjesta dostave" }), countEl),
      chipBox),
    h("div", { class: "map-block" },
      h("p", { class: "eyebrow", text: "Algoritam" }),
      h("span", { class: "select map-select map-algo" }, algoMark, algoSelect, algoText, icon("chevron-down"))),
    resultPanel,
    legsBlock,
    about);
  body.replaceChildren(h("div", { class: "map-work" }, mapBox, side));

  const stage = createStage(canvas, { compact: true });
  const g = canvas.getContext("2d");
  stage.setView(view);

  // ── Prikaz izbora ─────────────────────────────────────────────────────────
  function renderChoice() {
    const info = infoOf(algo);
    const n = stops.size + 1;
    originSelect.value = String(origin);
    countEl.textContent = `${formatInt(stops.size)} od ${formatInt(cities.length - 1)}`;
    chipBox.replaceChildren(...chips.filter((_, i) => i !== origin));
    placed = false; // izabrani nazivi su veći, pa im se strana bira ponovo
    chips.forEach((chip, i) => {
      const on = stops.has(i);
      chip.classList.toggle("is-checked", on);
      chip.setAttribute("aria-pressed", String(on));
    });
    labelEls.forEach((label, i) => {
      label.classList.toggle("is-selected", stops.has(i));
      label.classList.toggle("is-origin", i === origin);
    });
    for (const [name, option] of algoOptions) {
      const off = !canRun(name, n);
      option.disabled = off;
      option.textContent = off ? `${infoOf(name).title} (do ${maxCities(name)} gradova)` : infoOf(name).title;
    }
    algoSelect.value = algo;
    algoMark.replaceChildren(groupMark(info.group, 10));
    algoName.textContent = info.title;
    algoNoteEl.textContent = algoNote(info, cities.length);
    stage.group = info.group;
    resultTitle.textContent = `Dužina rute · ${citiesText(n)}`;
    dirty = true;
  }

  function setMessage(title = "", detail = "", action = null) {
    messageEl.hidden = !title;
    messageTitle.textContent = title;
    messageDetail.textContent = detail;
    messageDetail.hidden = !detail;
    messageAction.hidden = !action;
    messageAction.replaceChildren(...(action ? [action] : []));
  }

  // Stari rezultat ostaje izblijedio dok novi ne stigne, da se stranica ne trese.
  function setStale(on) {
    resultPanel.classList.toggle("is-stale", on);
    legsBlock.classList.toggle("is-stale", on);
  }

  function clearResult() {
    motion.unroll(kmValue, "–");
    compareEl.replaceChildren();
    legsEl.replaceChildren();
    setStale(false);
  }

  function renderLegs(order) {
    const list = legs(order, chosen.map((i) => cities[i]));
    legsEl.style.setProperty("--rows", String(Math.max(1, Math.ceil(list.length / 2))));
    legsEl.replaceChildren(
      ...list.map((leg, i) =>
        h("li", {},
          h("span", { class: "map-leg-no mono", text: String(i + 1) }),
          h("span", { class: "map-leg-name", text: `${cities[chosen[leg.from]].name} – ${cities[chosen[leg.to]].name}` }),
          h("span", { class: "num", text: km(leg.km) }))),
    );
    // Redovi se popunjavaju jedan za drugim.
    [...legsEl.children].forEach((row, i) => {
      row.style.opacity = "0";
      motion.tween(180, (t) => {
        row.style.opacity = t >= 1 ? "" : String(t);
      }, { delay: i * 40 });
    });
  }

  function renderCompare(rows, length) {
    compareEl.replaceChildren(
      ...rows.map(({ info, value }) => {
        const share = length > 0 ? ((value - length) / length) * 100 : 0;
        const diff = Math.abs(share) < 0.05 ? "isto" : formatPercent(share, 1, { sign: true });
        return h("span", { class: "map-compare-item" },
          groupMark(info.group, 10),
          h("span", { text: info.title }),
          h("span", { class: "mono", text: `${km(value)} km` }),
          h("span", { class: "mono map-compare-diff", text: diff }));
      }),
    );
  }

  // ── Crtanje ───────────────────────────────────────────────────────────────
  // Paralele i meridijani u prikazu: stepen i položaj na platnu.
  function gridLines() {
    const [west, north] = stage.toWorld(0, 0);
    const [east, south] = stage.toWorld(stage.width, stage.height);
    const k = Math.cos((projection.lat0 * Math.PI) / 180);
    const lats = [];
    for (let lat = Math.ceil((latMin + south) / GRID_DEG) * GRID_DEG; lat <= latMin + north; lat += GRID_DEG) {
      lats.push({ deg: lat, at: stage.toScreen(0, lat - latMin)[1] });
    }
    const lons = [];
    for (let lon = Math.ceil((lonMin + west / k) / GRID_DEG) * GRID_DEG; lon <= lonMin + east / k; lon += GRID_DEG) {
      lons.push({ deg: lon, at: stage.toScreen((lon - lonMin) * k, 0)[0] });
    }
    return { lats, lons };
  }

  // Oznake stepeni uz lijevu i donju ivicu: tekst i tačka od koje se ispisuje.
  function gridLabels({ lats, lons } = gridLines()) {
    const out = [];
    for (const { deg, at } of lats) {
      if (at > 16 && at < stage.height - 30) out.push({ text: degrees(deg, "N"), x: 10, y: at - 6 });
    }
    for (const { deg, at } of lons) {
      if (at > 40 && at < stage.width - 50) out.push({ text: degrees(deg, "E"), x: at + 6, y: stage.height - 18 });
    }
    return out;
  }

  function placeLabels() {
    const compact = isCompactMap(stage.width, stage.height);
    mapBox.classList.toggle("is-compact", compact);
    const screens = world.map(([wx, wy]) => stage.toScreen(wx, wy));
    labelEls.forEach((label, i) => {
      label.style.left = `${screens[i][0]}px`;
      label.style.top = `${screens[i][1]}px`;
    });
    if (compact) {
      // Vide se samo nazivi polazišta i izabranih mjesta; raspoređuju se da se ne prekriju.
      const shown = [origin, ...[...stops].sort((a, b) => screens[a][1] - screens[b][1])];
      const sides = placeMapLabels(shown.map((i) => ({
        x: screens[i][0], y: screens[i][1], width: labelEls[i].offsetWidth, height: labelEls[i].offsetHeight, home: labelEls[i].dataset.home,
      })), { width: stage.width, height: stage.height },
      // Oznake stepeni su ispisane slovima od 10 px, oko 6 px po znaku.
      gridLabels().map(({ text, x, y }) => [x, y - 10, x + text.length * 6.1, y + 2]));
      shown.forEach((i, k) => {
        labelEls[i].dataset.side = sides[k];
      });
      return;
    }
    labelEls.forEach((label, i) => {
      // Naziv koji bi izašao iz panela prelazi na drugu stranu tačke ili ispod nje.
      const width = label.offsetWidth;
      if (width > 0) label.dataset.side = labelSide({ home: label.dataset.home, x: screens[i][0], width, canvas: stage.width });
    });
  }

  function drawGrid() {
    const lineColor = cssVar("--line", canvas);
    g.font = `400 10px ${cssVar("--font-mono", canvas) || "monospace"}`;
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.lineWidth = 1;
    g.setLineDash([]);
    const { lats, lons } = gridLines();
    g.globalAlpha = 0.55;
    g.strokeStyle = lineColor;
    g.beginPath();
    for (const { at } of lats) {
      const y = Math.round(at) + 0.5;
      g.moveTo(0, y);
      g.lineTo(stage.width, y);
    }
    for (const { at } of lons) {
      const x = Math.round(at) + 0.5;
      g.moveTo(x, 0);
      g.lineTo(x, stage.height);
    }
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = cssVar("--text-3", canvas);
    for (const { text, x, y } of gridLabels({ lats, lons })) g.fillText(text, x, y);
  }

  function drawOutline() {
    g.lineWidth = 1.5;
    g.lineJoin = "round";
    g.setLineDash([]);
    g.strokeStyle = cssVar("--line", canvas);
    for (const ring of rings) {
      stage.polygon(ring, { fill: "--surface-2" });
      g.beginPath();
      ring.forEach(([x, y], i) => {
        const [px, py] = stage.toScreen(x, y);
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.closePath();
      g.stroke();
    }
  }

  function drawFurniture() {
    const mono = cssVar("--font-mono", canvas) || "monospace";
    const display = cssVar("--font-display", canvas) || "serif";
    const [sx, sy] = stage.toScreen(...projection.toXY(SEA.lat, SEA.lon));
    // Na uskoj karti natpis mora je manji i odmaknut od oznake paralele ispod sebe.
    const compact = isCompactMap(stage.width, stage.height);
    g.font = `italic 400 ${compact ? 15 : 18}px ${display}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = cssVar("--text-3", canvas);
    g.fillText(SEA.text, Math.max(compact ? 62 : 90, sx), compact ? sy - 8 : sy);
    // Razmjernik: jedinica svijeta je stepen širine.
    const [x0] = stage.toScreen(0, 0);
    const [x1] = stage.toScreen(SCALE_KM / KM_PER_DEG, 0);
    const length = x1 - x0;
    const right = stage.width - 36;
    const y = stage.height - 46;
    g.font = `400 10px ${mono}`;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillText(`${SCALE_KM} km`, right - length, y - 10);
    g.fillStyle = cssVar("--text-2", canvas);
    g.fillRect(right - length, y - 1, length, 2);
  }

  function drawMarks() {
    const text = cssVar("--text", canvas);
    const ring = cssVar("--text-3", canvas);
    const back = cssVar("--surface-2", canvas);
    g.setLineDash([]);
    cities.forEach((_, i) => {
      if (i === origin) return;
      const [x, y] = stage.toScreen(world[i][0], world[i][1]);
      // s: 0 je prazna tačka, 1 izabrana; između raste i puni se (150 ms).
      const s = dots.get(i)?.s ?? (stops.has(i) ? 1 : 0);
      g.lineWidth = 1.5;
      if (s < 1) {
        g.beginPath();
        g.arc(x, y, 3.5, 0, 2 * Math.PI);
        g.fillStyle = back;
        g.fill();
        g.strokeStyle = ring;
        g.stroke();
      }
      if (s > 0) {
        g.beginPath();
        g.arc(x, y, 4 * s, 0, 2 * Math.PI);
        g.fillStyle = text;
        g.fill();
        if (s >= 1) {
          g.strokeStyle = back;
          g.stroke();
        }
      }
    });
    // Polazište: kvadrat 14 px sa ivicom boje grupe.
    const [x, y] = stage.toScreen(world[origin][0], world[origin][1]);
    g.fillStyle = text;
    g.fillRect(x - 7, y - 7, 14, 14);
    g.lineWidth = 2;
    g.strokeStyle = cssVar(`--g-${stage.group}`, canvas) || text;
    g.strokeRect(x - 6, y - 6, 12, 12);
  }

  // Stara ruta čeka novu, pa prelazi u nju; boja prelazi u boju nove grupe.
  function drawGhost() {
    const line = ghost.pair ? lerpRoute(ghost.pair, ghost.t) : ghost.points;
    stage.polyline(line, "route-final", { closed: true, group: ghost.group });
    if (ghost.pair) stage.withAlpha(ghost.t, () => stage.polyline(line, "route-final", { closed: true }));
  }

  function dropGhost() {
    ghost?.anim?.cancel();
    ghost = null;
    dirty = true;
  }

  // Pri promjeni algoritma gotova ruta ostaje na karti dok nova ne stigne.
  function keepGhost(group) {
    if (motion.reduced) return dropGhost();
    const order = finished ? (current?.state.best?.order ?? finalOrder) : null;
    if (order) {
      ghost?.anim?.cancel();
      ghost = { points: order.map((k) => world[chosen[k]]), group, pair: null, t: 0, anim: null };
    } else if (ghost?.pair) {
      // Novi izbor usred prelaza: nastavlja se od linije koja je na karti.
      ghost.anim?.cancel();
      ghost = { points: lerpRoute(ghost.pair, ghost.t), group: ghost.group, pair: null, t: 0, anim: null };
    }
    return undefined;
  }

  function morphTo(order) {
    const mine = ghost;
    mine.pair = pairRoutes(mine.points, order.map((k) => world[chosen[k]]), morphSamples(chosen.length));
    mine.anim = motion.tween(MORPH_MS, (t) => {
      mine.t = t;
      dirty = true;
    }, {
      ease: "inOut",
      onDone() {
        if (ghost === mine) ghost = null;
        dirty = true;
      },
    });
  }

  function growDot(i, on) {
    const dot = dots.get(i) ?? { s: on ? 0 : 1, anim: null };
    dot.anim?.cancel();
    dots.set(i, dot);
    const from = dot.s;
    const to = on ? 1 : 0;
    dot.anim = motion.tween(DOT_MS, (t) => {
      dot.s = from + (to - from) * t;
      dirty = true;
    }, {
      onDone() {
        if (dots.get(i) === dot) dots.delete(i);
      },
    });
  }

  function draw() {
    if (stage.resize() || !placed) {
      placed = true;
      placeLabels();
    }
    stage.clear();
    drawOutline();
    drawGrid();
    drawFurniture();
    if (ghost) drawGhost();
    else if (current) current.module.draw(stage, current.state, { t: 1, instant: true });
    else if (finalOrder) stage.route(finalOrder, "route-final");
    drawMarks();
  }

  // ── Pokretanje ────────────────────────────────────────────────────────────
  function drop() {
    player?.destroy();
    run?.cancel();
    player = null;
    run = null;
    current = null;
    finalOrder = null;
    finished = false;
    dirty = true;
  }

  // Poruka umjesto rezultata: nema šta da se računa ili motor ne radi.
  function idle(title, detail = "", action = null) {
    dropGhost();
    clearResult();
    setMessage(title, detail, action);
  }

  // Svaka promjena izbora otkazuje prethodno i, poslije zadrške, pokreće novo.
  function schedule() {
    token += 1;
    clearTimeout(timer);
    drop();
    renderChoice();
    setStale(true);
    timer = setTimeout(start, DEBOUNCE_MS);
  }

  function finish(mine, order, length, latlon) {
    finished = true;
    motion.roll(kmValue, length, { format: km, from: 0 });
    if (ghost) morphTo(order);
    renderLegs(order);
    setMessage();
    setStale(false);
    compare(mine, length, latlon);
    dirty = true;
  }

  async function compare(mine, length, latlon) {
    compareEl.replaceChildren();
    const rows = [];
    for (const name of COMPARE) {
      const info = infoOf(name);
      if (name === algo || !info) continue;
      try {
        const result = await engine.solve({ algo: name, points: latlon, metric: "haversine", minTotalMs: 0 });
        if (mine !== token) return;
        rows.push({ info, value: result.length });
      } catch {
        if (mine !== token) return;
      }
    }
    renderCompare(rows, length);
  }

  async function start() {
    const mine = token;
    const info = infoOf(algo);
    chosen = [origin, ...[...stops].sort((a, b) => a - b)];
    const n = chosen.length;
    if (n < 2) return idle("Izaberi bar jedno mjesto dostave.");
    const plan = runPlan(algo, n, info.title);
    if (plan.kind === "excluded") {
      return idle(plan.message.title, `${plan.message.detail} Izaberi manje mjesta ili drugi algoritam.`);
    }
    if (!engine) return idle("Ovaj browser ne može pokrenuti Python, pa mapa ne računa rute.");
    if (engine.state === "failed") {
      const retry = h("button", { class: "btn-secondary", type: "button", text: "Pokušaj ponovo", onclick: () => engine.retry() });
      return idle("Python se nije učitao.", engine.error ?? "", retry);
    }
    if (engine.state !== "ready") {
      return idle("Učitavam Python…", "Algoritmi se izvršavaju u browseru; prvo učitavanje traje nekoliko sekundi.");
    }

    const latlon = chosen.map((i) => [cities[i].lat, cities[i].lon]);
    const points = chosen.map((i) => world[i]);
    const labels = chosen.map((i) => cities[i].name);
    const controls = paramControls(algo, n, registry.defaults);
    const params = paramsFor(algo, n, Object.fromEntries(controls.map((c) => [c.key, c.value])));
    stage.setPoints(points, labels.map(() => ""));
    setMessage("Računam rutu…");
    try {
      const module = moduleFor(algo);
      if (!module) {
        // Bez modula za crtanje prikazuje se samo završna ruta.
        const result = await engine.solve({ algo, points: latlon, metric: "haversine", params, minTotalMs: 0 });
        if (mine !== token) return undefined;
        finalOrder = result.order;
        finish(mine, result.order, result.length, latlon);
        return undefined;
      }
      let initialOrder = null;
      if (algo === "two_opt") {
        initialOrder = (await engine.solve({ algo: "nearest_neighbor", points: latlon, metric: "haversine", minTotalMs: 0 })).order;
        if (mine !== token) return undefined;
      }
      const ctx = {
        n, points, labels, metric: "haversine", params, compact: true, initialOrder,
        dist: (a, b) => haversineKm(latlon[a], latlon[b]),
      };
      const state = module.init(ctx);
      const started = await engine.startRun({
        algo, points: latlon, metric: "haversine", detail: "summary", params,
        minorBudget: BUDGET, keyBudget: BUDGET, count: false,
      });
      if (mine !== token) {
        started.cancel();
        return undefined;
      }
      run = started;
      current = { module, state };
      player = createPlayer({
        run: started,
        weight: (step) => module.pace[step.type] ?? 1,
        onSteps(steps) {
          if (mine !== token) return;
          for (const step of steps) module.apply(state, step);
          dirty = true;
          if (state.done && !finished) finish(mine, state.best.order, state.best.length, latlon);
          else if (!state.done) {
            setMessage("Računam rutu…", module.raceLine(state));
            // Kilometri prate najbolju rutu dok raste.
            if (!ghost && Number.isFinite(state.best?.length)) motion.roll(kmValue, state.best.length, { format: km, from: 0 });
          }
        },
        onError(error) {
          if (mine === token) fail(error);
        },
      });
      // Uz morf se koraci ne crtaju, pa se ne čeka na njih.
      player.setSpeed(ghost ? MORPH_PLAY_SPEED : PLAY_SPEED);
      player.play();
      dirty = true;
    } catch (error) {
      if (mine === token) fail(error);
    }
    return undefined;
  }

  // Greška u Pythonu: pokretanje se odbacuje, motor ostaje.
  function fail(error) {
    if (error?.kind === "cancelled" || error?.kind === "init") return;
    drop();
    if (error?.kind === "aborted") return; // motor se ponovo učitava; onState pokreće novo
    idle(
      error?.kind === "python" ? `Greška u Pythonu: ${error.message}` : `Greška: ${error?.message ?? error}`,
      "Ruta nije izračunata. Promijeni izbor i pokušaj ponovo.",
    );
  }

  // ── Izbor ─────────────────────────────────────────────────────────────────
  function toggleStop(i) {
    if (i === origin) return;
    if (stops.has(i)) stops.delete(i);
    else stops.add(i);
    growDot(i, stops.has(i));
    dropGhost();
    schedule();
  }

  originSelect.addEventListener("change", () => {
    origin = Number(originSelect.value);
    stops.delete(origin);
    dropGhost();
    schedule();
  });
  algoSelect.addEventListener("change", () => {
    keepGhost(stage.group);
    algo = algoSelect.value;
    schedule();
  });

  const cityAt = (event) => {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let best = -1;
    let bestDistance = hitRadius(pointerType, HIT_RADIUS);
    world.forEach(([x, y], i) => {
      const [sx, sy] = stage.toScreen(x, y);
      const distance = Math.hypot(sx - px, sy - py);
      if (distance <= bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  };
  canvas.addEventListener("pointerdown", (event) => {
    pointerType = event.pointerType || "mouse";
  });
  canvas.addEventListener("pointermove", (event) => {
    pointerType = event.pointerType || "mouse";
    const hit = cityAt(event);
    canvas.style.cursor = hit >= 0 && hit !== origin ? "pointer" : "";
  });
  canvas.addEventListener("click", (event) => {
    const hit = cityAt(event);
    if (hit >= 0) toggleStop(hit);
  });

  // ── Petlja ────────────────────────────────────────────────────────────────
  let last = performance.now();
  function frame(now) {
    const dt = now - last;
    last = now;
    player?.tick(dt);
    if (dirty) {
      dirty = false;
      draw();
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
  // Gotova ruta ostaje i kad se motor ponovo učita; sve ostalo kreće iznova.
  engine?.onState(() => {
    if (!finished) schedule();
  });

  schedule();
  requestAnimationFrame(frame);
}
