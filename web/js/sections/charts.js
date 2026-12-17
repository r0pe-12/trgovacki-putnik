// Sekcija „Mjerenja”: grafikoni (SVG) i tabele iz web/data/benchmarks.json. Radi bez motora.

import { formatInt, formatNum } from "../format.js";
import { GROUPS, groupMark } from "../groups.js";
import {
  decadeTicks, exponentOf, formatTime, linePath, linearScale, logScale, machineLabel, niceCeil, plotFor, RATIO_ROWS,
  ratioRange, seriesFor, spreadLabels,
} from "./chart-math.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const DASHES = ["", "8 5", "2 4"]; // redom unutar grupe: puna, crtice, tačke
const TIME_X_TICKS = [4, 10, 20, 50, 100, 200, 500, 1000, 2000];
const LIMIT_S = 60;
const LINE_MS = 900; // iscrtavanje linija jedne grupe
const GROUP_GAP_MS = 150; // razmak između grupa
const ROLL_MS = 300;
const TSPLIB = ["eil51", "berlin52", "kroA100", "ch150", "kroA200"];
const THEORY = {
  brute_force: "n do n + 1",
  held_karp: "oko 2",
  branch_and_bound: "zavisi od instance",
  mst_approx: "2",
  nearest_neighbor: "2",
  cheapest_insertion: "2 do 3",
  two_opt: "2 po prolazu",
  simulated_annealing: "2, asimptotski",
  ant_colony: "2",
};
// Natpisi u polju grafikona vremena: [x, y] u koordinatama polja (iz dizajna).
const NOTES = [
  [246, 54, "tačni algoritmi", "vrijeme se množi pri svakom novom gradu"],
  [262, 100, "metaheuristike", "sporije, ali rastu blago"],
  [560, 314, "konstruktivne, lokalna pretraga, MST", "rast približno kvadratan"],
];

function h(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function s(name, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  if (text !== undefined) el.textContent = text;
  return el;
}

// Oznaka grupe u SVG-u (isti oblici kao .mark u CSS-u).
function svgMark(group, cx, cy, size) {
  const r = size / 2;
  const base = { class: "chart-mark", "data-group": group };
  if (group === "approx") {
    return s("path", { ...base, d: `M${cx},${cy - r}L${cx + r},${cy}L${cx},${cy + r}L${cx - r},${cy}Z` });
  }
  if (group === "constructive") {
    return s("path", { ...base, d: `M${cx},${cy - r}L${cx + r},${cy + r}L${cx - r},${cy + r}Z` });
  }
  if (group === "local") return s("rect", { ...base, x: cx - r, y: cy - r, width: size, height: size });
  if (group === "meta") {
    return s("circle", { class: "chart-mark is-ring", "data-group": group, cx, cy, r: r * 0.75, "stroke-width": size / 4 });
  }
  return s("circle", { ...base, cx, cy, r });
}

function dateLabel(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day}. ${month}. ${year}`;
}

function formatMemory(mb) {
  return mb >= 1000 ? `${formatNum(mb / 1000, 2)} GB` : `${formatNum(mb, mb < 10 ? 1 : 0)} MB`;
}

// Uzorak linije uz ime u tabeli rasta.
function lineSample(algo) {
  const svg = s("svg", { class: "chart-sample", viewBox: "0 0 30 10", width: 30, height: 10, "aria-hidden": "true" });
  svg.append(s("line", { class: "chart-line", "data-group": algo.group, x1: 0, y1: 5, x2: 30, y2: 5, "stroke-dasharray": algo.dash }));
  return svg;
}

function nameCell(algo, { sample = false } = {}) {
  const td = h("td");
  const name = h("span", "name");
  name.append(groupMark(algo.group, 10));
  if (sample) name.append(lineSample(algo));
  name.append(algo.title);
  td.append(name);
  return td;
}

function table(headers) {
  const el = h("table", "table chart-table");
  const row = h("tr");
  headers.forEach((header, i) => {
    const th = h("th", i === 0 ? "" : "num");
    th.scope = "col";
    if (typeof header === "string") th.textContent = header;
    else th.append(header);
    row.append(th);
  });
  const head = h("thead");
  head.append(row);
  const body = h("tbody");
  el.append(head, body);
  return { el, body };
}

// Okvir polja sa lebdećim ispisom; `pick(px)` → { x, title, rows: [{ algo, value }] } ili null.
function attachHover({ wrap, svg, plot, layer, pick }) {
  const tip = h("div", "chart-tip");
  tip.hidden = true;
  wrap.append(tip);
  const clear = () => {
    tip.hidden = true;
    layer.replaceChildren();
  };
  // Mišem ispis prati pokazivač i nestaje kad on izađe. Prstom se javlja na dodir ili
  // prevlačenje po grafikonu i ostaje dok se ne dodirne nešto drugo na stranici.
  let pinned = false;
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") clear();
  });
  document.addEventListener("pointerdown", (event) => {
    if (pinned && !svg.contains(event.target)) {
      pinned = false;
      clear();
    }
  });
  const show = (event) => {
    if (event.pointerType === "touch") pinned = true;
    const box = svg.getBoundingClientRect();
    const scale = svg.viewBox.baseVal.width / box.width;
    const px = (event.clientX - box.left) * scale - plot.left;
    const py = (event.clientY - box.top) * scale - plot.top;
    if (px < -8 || px > plot.width + 8 || py < 0 || py > plot.height) return clear();
    const found = pick(px);
    if (!found) return clear();
    layer.replaceChildren(
      s("line", { class: "chart-cursor", x1: found.x, x2: found.x, y1: 0, y2: plot.height }),
      ...found.rows.map((row) => s("circle", { class: "chart-dot", "data-group": row.algo.group, cx: found.x, cy: row.y, r: 3 })),
    );
    tip.replaceChildren(h("p", "eyebrow", found.title));
    for (const row of found.rows) {
      const line = h("p", "chart-tip-row");
      const name = h("span", "name");
      name.append(groupMark(row.algo.group, 9), row.algo.title);
      line.append(name, h("span", "num", row.value));
      tip.append(line);
    }
    tip.hidden = false;
    const left = (plot.left + found.x) / scale;
    const flip = found.x > plot.width / 2;
    // Ispis stoji uz kursor, sa strane na kojoj ima mjesta, i ne izlazi iz okvira grafikona.
    const wide = tip.offsetWidth;
    const at = flip ? left - 14 - wide : left + 14;
    tip.style.left = `${Math.max(0, Math.min(at, box.width - wide))}px`;
    tip.style.top = `${(plot.top + 8) / scale}px`;
    return undefined;
  };
  svg.addEventListener("pointermove", show);
  svg.addEventListener("pointerdown", show);
}

function nearest(values, target, distance) {
  let best = null;
  let bestD = Infinity;
  for (const value of values) {
    const d = distance(value, target);
    if (d < bestD) {
      bestD = d;
      best = value;
    }
  }
  return best;
}

// ── Grafikon vremena ─────────────────────────────────────────────────────────
function timeChart(bench, algos, width = null) {
  const plot = plotFor("time", width);
  const svg = s("svg", {
    class: plot.fitted ? "chart is-fitted" : "chart",
    viewBox: `0 0 ${plot.left + plot.width + plot.right} ${plot.top + plot.height + plot.bottom}`,
    role: "img",
    "aria-label": "Vrijeme rješavanja po algoritmu u zavisnosti od broja gradova; obje ose su logaritamske.",
  });
  const x = logScale(4, 2000, 0, plot.width);
  const y = logScale(1e-6, 100, plot.height, 0);
  const root = s("g", { transform: `translate(${plot.left},${plot.top})` });
  svg.append(root);

  for (const tick of decadeTicks(1e-6, 100)) {
    root.append(
      s("line", { class: "chart-grid", x1: 0, x2: plot.width, y1: y(tick), y2: y(tick) }),
      s("text", { class: "chart-tick", x: -14, y: y(tick) + 4, "text-anchor": "end" }, formatTime(tick)),
    );
  }
  TIME_X_TICKS.forEach((tick, i) => {
    root.append(s("line", { class: "chart-grid", x1: x(tick), x2: x(tick), y1: 0, y2: plot.height }));
    // Na uskom polju natpis ima svaka druga crta, da se brojevi ne dodiruju.
    if (plot.narrow && i % 2 === 1) return;
    root.append(s("text", { class: "chart-tick", x: x(tick), y: plot.height + 20, "text-anchor": "middle" }, formatInt(tick)));
  });
  root.append(
    s("path", { class: "chart-axis", d: `M0,0V${plot.height}H${plot.width}` }),
    s("text", { class: "chart-tick", x: plot.width, y: plot.height + 42, "text-anchor": "end" }, "broj gradova n"),
    s("line", { class: "chart-limit", x1: 0, x2: plot.width, y1: y(LIMIT_S), y2: y(LIMIT_S) }),
    s("text", { class: "chart-tick", x: plot.width - (plot.narrow ? 6 : 22), y: y(LIMIT_S) + 17, "text-anchor": "end" }, `granica mjerenja: ${LIMIT_S} s po pokretanju`),
  );

  const lines = new Map(); // ime → <g>
  for (const algo of algos) {
    const points = seriesFor(bench.time, algo.name, "n", "median_s").map(([n, t]) => [x(n), y(t)]);
    const g = s("g", { class: "chart-series", "data-group": algo.group, "data-algo": algo.name });
    g.append(s("path", { class: "chart-line", d: linePath(points), "stroke-dasharray": algo.dash }));
    const dots = s("g", { class: "chart-points" });
    for (const [cx, cy] of points) dots.append(s("circle", { class: "chart-dot", cx, cy, r: 2.5 }));
    g.append(dots);
    lines.set(algo.name, g);
    root.append(g);
  }
  // Natpisi u polju: mjesta iz dizajna, srazmjerno polju. Natpis koji ne bi stao do
  // desne ivice poravnava se uz nju; na uskom polju objašnjenja idu ispod grafikona.
  const noteList = h("ul", "chart-notes");
  for (const [nx, ny, title, detail] of NOTES) {
    const px = (nx / 820) * plot.width;
    // Na uskom polju gornji natpisi silaze ispod natpisa granice mjerenja.
    const py = (ny / 400) * plot.height + (plot.narrow && ny < 200 ? 16 : 0);
    const longest = Math.max(title.length, plot.narrow ? 0 : detail.length) * 7;
    const end = plot.fitted && px + longest > plot.width - 4;
    const at = { x: end ? plot.width - 6 : px, "text-anchor": end ? "end" : "start" };
    root.append(s("text", { class: "chart-note-title", ...at, y: py }, title));
    if (!plot.narrow) root.append(s("text", { class: "chart-note-detail", ...at, y: py + 18 }, detail));
    const item = h("li");
    item.append(h("strong", "", title), `: ${detail}`);
    noteList.append(item);
  }
  const layer = s("g", { class: "chart-hover" });
  root.append(layer);

  const wrap = h("div", "chart-plot");
  wrap.append(svg);
  const ns = [...new Set(bench.time.map((row) => row.n))];
  attachHover({
    wrap, svg, plot, layer,
    pick(px) {
      const n = nearest(ns, px, (value, target) => Math.abs(x(value) - target));
      const rows = [];
      for (const algo of algos) {
        const row = bench.time.find((r) => r.algo === algo.name && r.n === n);
        if (row) rows.push({ algo, y: y(row.median_s), value: formatTime(row.median_s) });
      }
      return { x: x(n), title: `n = ${formatInt(n)}`, rows };
    },
  });

  const focus = (name) => {
    svg.classList.toggle("has-focus", name !== null);
    for (const [algo, g] of lines) g.classList.toggle("is-focus", algo === name);
  };
  const el = h("div", "chart-fig");
  el.append(wrap);
  if (plot.narrow) el.append(noteList);
  return { el, focus };
}

// ── Tabele rasta ─────────────────────────────────────────────────────────────
function growthTables(bench, algos, focus) {
  const box = h("div", "charts-side");
  const head = (label, formula) => {
    const span = h("span", "", label);
    if (formula) span.append(" · ", h("span", "chart-formula", formula));
    return span;
  };
  const rollers = []; // { group, cell, render(t) }: izmjerene vrijednosti koje se odvrte uz svoju liniju
  let pinnedRow = null; // { name, row }: red čija je linija zadržana istaknuta
  const addRow = (body, algo, values, digits) => {
    const row = h("tr");
    row.tabIndex = 0;
    const render = (t) => values.map((value) => formatNum(value * t, digits)).join("–");
    const cell = h("td", "num", values.length > 0 ? render(1) : "–");
    if (values.length > 0) rollers.push({ group: algo.group, cell, render });
    row.append(nameCell(algo, { sample: true }), cell, h("td", "num chart-theory", THEORY[algo.name] ?? ""));
    // Prelazak mišem ili fokus ističe liniju; dodir (klik) je zadrži dok se red ne dodirne ponovo.
    row.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") focus(algo.name);
    });
    row.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") focus(pinnedRow?.name ?? null);
    });
    row.addEventListener("focus", () => focus(algo.name));
    row.addEventListener("blur", () => focus(pinnedRow?.name ?? null));
    row.addEventListener("click", () => {
      pinnedRow?.row.classList.remove("is-highlighted");
      pinnedRow = pinnedRow?.name === algo.name ? null : { name: algo.name, row };
      pinnedRow?.row.classList.add("is-highlighted");
      focus(pinnedRow?.name ?? null);
    });
    body.append(row);
  };

  const exact = table([head("Tačni", "t(n+1) / t(n)"), "Izmjereno", "Teorija"]);
  for (const algo of algos.filter((a) => a.exact)) {
    const range = ratioRange(bench.growth, algo.name);
    const digits = range && range.max < 3 ? 2 : 1;
    addRow(exact.body, algo, range ? [range.min, range.max] : [], digits);
  }
  const poly = table([head("Polinomski · eksponent"), "Izmjereno", "Teorija"]);
  for (const algo of algos.filter((a) => !a.exact)) {
    const exponent = exponentOf(bench.growth, algo.name);
    addRow(poly.body, algo, exponent === null ? [] : [exponent], 2);
  }
  exact.el.classList.add("chart-table--growth");
  poly.el.classList.add("chart-table--growth");
  box.append(exact.el, poly.el);

  // Napomena iz podataka: šta zaustavlja koji tačni algoritam.
  const last = (rows, algo) => rows.filter((r) => r.algo === algo).sort((a, b) => b.n - a.n)[0];
  const brute = last(bench.time, "brute_force");
  const heldKarp = last(bench.memory, "held_karp");
  const bnb = last(bench.time, "branch_and_bound");
  if (brute && heldKarp) {
    let text = `Odnos je raspon na ${RATIO_ROWS} najveće izmjerene veličine. Grubu silu zaustavlja vrijeme (n = ${brute.n} traje ${formatTime(brute.median_s)}), a Held-Karp memorija (n = ${heldKarp.n} traži ${formatMemory(heldKarp.peak_mb)}).`;
    if (bnb) text += ` Grananje i ograničavanje staje na n = ${bnb.n}, jer bi sljedeća veličina prešla ${LIMIT_S} sekundi.`;
    box.append(h("p", "chart-note", text));
  }
  return { el: box, rollers };
}

// Linije se iscrtavaju s lijeva nadesno kad grafikon prvi put uđe u prikaz: grupa
// po grupa, prvo tačni. Vraća false kad se ne animira (linije su odmah tu).
let clipCount = 0;
function drawIn(root, motion, onGroup = () => {}) {
  const series = [...root.querySelectorAll(".chart-series")];
  if (!motion || motion.reduced || !motion.gsap || series.length === 0) return false;
  const order = GROUPS.map((group) => group.key).filter((key) => series.some((g) => g.dataset.group === key));
  for (const g of series) g.style.visibility = "hidden";
  motion.onEnter(root, () => {
    const defs = s("defs");
    series[0].ownerSVGElement.prepend(defs);
    for (const g of series) {
      const box = g.getBBox();
      const rect = s("rect", { x: box.x - 8, y: box.y - 8, width: 0, height: box.height + 16 });
      clipCount += 1;
      const clip = s("clipPath", { id: `chart-clip-${clipCount}` });
      clip.append(rect);
      defs.append(clip);
      g.setAttribute("clip-path", `url(#${clip.id})`);
      g.style.visibility = "";
      motion.tween(LINE_MS, (t) => rect.setAttribute("width", String((box.width + 16) * t)), {
        ease: "inOut",
        delay: order.indexOf(g.dataset.group) * GROUP_GAP_MS,
        onDone() {
          g.removeAttribute("clip-path");
          clip.remove();
        },
      });
    }
    order.forEach((key, i) => onGroup(key, i * GROUP_GAP_MS));
  }, { threshold: 0.3 });
  return true;
}

// ── Odstupanje na malim instancama ───────────────────────────────────────────
function qualityChart(bench, algos, width = null) {
  const plot = plotFor("quality", width);
  const svg = s("svg", {
    class: plot.fitted ? "chart is-fitted" : "chart",
    viewBox: `0 0 ${plot.left + plot.width + plot.right} ${plot.top + plot.height + plot.bottom}`,
    role: "img",
    "aria-label": "Prosječno odstupanje od optimuma u procentima na malim instancama.",
  });
  const rows = bench.quality_small;
  const ns = [...new Set(rows.map((row) => row.n))].sort((a, b) => a - b);
  const top = niceCeil(Math.max(...rows.map((row) => row.gap_mean)), 10);
  const x = linearScale(ns[0], ns[ns.length - 1], 0, plot.width);
  const y = linearScale(0, top, plot.height, 0);
  const root = s("g", { transform: `translate(${plot.left},${plot.top})` });
  svg.append(root);

  for (let tick = 0; tick <= top; tick += 10) {
    root.append(
      s("line", { class: "chart-grid", x1: 0, x2: plot.width, y1: y(tick), y2: y(tick) }),
      s("text", { class: "chart-tick", x: -10, y: y(tick) + 4, "text-anchor": "end" }, `${formatInt(tick)} %`),
    );
  }
  ns.forEach((n, i) => {
    if (i % 2 === 0) root.append(s("text", { class: "chart-tick", x: x(n), y: plot.height + 20, "text-anchor": "middle" }, formatInt(n)));
  });
  root.append(
    s("path", { class: "chart-axis", d: `M0,0V${plot.height}H${plot.width}` }),
    s("text", { class: "chart-tick", x: plot.width, y: plot.height + 40, "text-anchor": "end" }, "n"),
  );

  const shown = [];
  for (const algo of algos) {
    const series = seriesFor(rows, algo.name, "n", "gap_mean");
    if (series.length === 0) continue;
    const g = s("g", { class: "chart-series", "data-group": algo.group });
    g.append(s("path", { class: "chart-line", d: linePath(series.map(([n, gap]) => [x(n), y(gap)])), "stroke-dasharray": algo.dash }));
    root.append(g);
    shown.push({ algo, lastValue: series[series.length - 1][1] });
  }
  // Oznake uz kraj linija; one koje bi se preklopile razmiču se na 18 px. Na uskom
  // polju za njih nema mjesta, pa ista imena i vrijednosti stoje u legendi ispod.
  const legend = h("ul", "chart-legend");
  const ys = spreadLabels(shown.map((item) => y(item.lastValue)), 18, 0, plot.height);
  shown.forEach((item, i) => {
    if (plot.narrow) {
      const row = h("li");
      const name = h("span", "name");
      name.append(groupMark(item.algo.group, 9), lineSample(item.algo), item.algo.title);
      row.append(name, h("span", "num", `${formatNum(item.lastValue, 1)} %`));
      legend.append(row);
      return;
    }
    const label = s("text", { class: "chart-label", x: plot.width + 34, y: ys[i] + 4 }, item.algo.title);
    label.append(s("tspan", { class: "chart-label-value", dx: 8 }, formatNum(item.lastValue, 1)));
    root.append(svgMark(item.algo.group, plot.width + 20, ys[i], 9), label);
  });
  const layer = s("g", { class: "chart-hover" });
  root.append(layer);

  const wrap = h("div", "chart-plot");
  wrap.append(svg);
  attachHover({
    wrap, svg, plot, layer,
    pick(px) {
      const n = nearest(ns, px, (value, target) => Math.abs(x(value) - target));
      const found = [];
      for (const { algo } of shown) {
        const row = rows.find((r) => r.algo === algo.name && r.n === n);
        if (row) found.push({ algo, y: y(row.gap_mean), value: `${formatNum(row.gap_mean, 1)} %` });
      }
      return { x: x(n), title: `n = ${formatInt(n)}`, rows: found };
    },
  });
  const el = h("div", "chart-fig");
  el.append(wrap);
  if (plot.narrow) {
    const last = ns[ns.length - 1];
    el.append(h("p", "eyebrow chart-legend-title", `Odstupanje za n = ${formatInt(last)}`), legend);
  }
  return el;
}

// ── Tabela TSPLIB ────────────────────────────────────────────────────────────
function tsplibTable(bench, algos) {
  const rows = bench.quality_tsplib;
  const instances = TSPLIB.filter((name) => rows.some((row) => row.instance === name));
  const { el, body } = table(["Algoritam", ...instances.map((name) => h("span", "chart-formula", name))]);
  for (const algo of algos) {
    const mine = rows.filter((row) => row.algo === algo.name);
    if (mine.length === 0) continue;
    const tr = h("tr");
    tr.append(nameCell(algo));
    for (const name of instances) {
      const row = mine.find((r) => r.instance === name);
      let text = "–";
      if (row) {
        text = formatNum(row.gap_mean, 1);
        if (algo.randomized) text += `±${formatNum(row.gap_std, 1)}`;
      }
      tr.append(h("td", "num", text));
    }
    body.append(tr);
  }
  // Na telefonu šest kolona ne staje: tabela skroluje vodoravno u svom okviru, a
  // kolona sa imenom ostaje na mjestu.
  const box = h("div");
  const scroll = h("div", "chart-scroll");
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "group");
  scroll.setAttribute("aria-label", "Tabela odstupanja na TSPLIB instancama");
  el.classList.add("chart-table--tsplib");
  scroll.append(el);
  box.append(scroll);
  const time = (algo) => rows.find((row) => row.algo === algo && row.instance === "kroA200")?.time_s;
  const [twoOpt, annealing, ants] = [time("two_opt"), time("simulated_annealing"), time("ant_colony")];
  if (twoOpt !== undefined && annealing !== undefined && ants !== undefined) {
    box.append(h("p", "chart-note", `Kvalitet treba čitati uz vrijeme: na kroA200 2-opt traje ${formatTime(twoOpt)}, kaljenje ${formatTime(annealing)}, a kolonija mrava ${formatTime(ants)}.`));
  }
  return box;
}

function block(title, sub, ...content) {
  const el = h("div", "chart-block");
  el.append(h("h3", "chart-title", title), h("p", "chart-sub", sub), ...content);
  return el;
}

export async function mount(el, app) {
  const body = el.querySelector(".section-body") ?? el;
  let bench = null;
  try {
    const response = await fetch(new URL("../../data/benchmarks.json", import.meta.url));
    if (!response.ok) throw new Error(String(response.status));
    bench = await response.json();
  } catch (error) {
    console.error("benchmarks.json se nije učitao", error);
  }
  if (!bench || !app.registry) {
    body.append(h("p", "notice", "Podaci mjerenja se nisu učitali."));
    return;
  }

  // Uzorak linije: redom unutar grupe, kako su algoritmi poređani u registru.
  const seen = new Map();
  const algos = app.registry.algorithms.map((a) => {
    const index = seen.get(a.group) ?? 0;
    seen.set(a.group, index + 1);
    return { ...a, dash: DASHES[index % DASHES.length] };
  });

  const { meta } = bench;
  const lead = h("p", "section-lead", `Vremena su izmjerena u običnom Pythonu (${meta.python}, ${machineLabel(meta.machine)}, ${dateLabel(meta.date)}), a ne u browseru. Svaka tačka je medijana preko 10 nasumičnih instanci te veličine.`);
  el.querySelector(".section-head")?.append(lead);

  // Ispod 1024 px grafikoni se crtaju u širini okvira, 1 : 1, da slova ostanu čitljiva;
  // na širem prozoru ostaju mjere iz dizajna.
  const fitted = typeof matchMedia === "function" ? matchMedia("(max-width: 1023px)") : null;
  const frameWidth = () => (fitted?.matches ? Math.round(body.getBoundingClientRect().width) || null : null);
  let drawnWidth = frameWidth();
  let time = timeChart(bench, algos, drawnWidth);
  const growth = growthTables(bench, algos, (name) => time.focus(name));
  const top = h("div", "charts-top");
  top.append(
    block("Vrijeme rješavanja u zavisnosti od broja gradova", "Obje ose su logaritamske: prava linija znači stepeni rast, a linija koja se savija naviše eksponencijalni.", time.el),
    growth.el,
  );

  const smallNs = bench.quality_small.map((row) => row.n);
  let quality = qualityChart(bench, algos, drawnWidth);
  const bottom = h("div", "charts-bottom");
  bottom.append(
    block("Odstupanje od optimuma na malim instancama", `Prosjek u procentima; optimum računa Held-Karp, n = ${Math.min(...smallNs)} do ${Math.max(...smallNs)}.`, quality),
    block("Odstupanje na TSPLIB instancama", "Procenti iznad objavljenog optimuma; uz slučajnost prosjek ± st. odstupanje preko 10 sjemena.", tsplibTable(bench, algos)),
  );
  body.append(top, bottom);

  // Izmjereni eksponenti i odnosi se odvrte kad se linija njihove grupe iscrta.
  const { motion } = app;
  const rolling = drawIn(time.el, motion, (group, delay) => {
    for (const item of growth.rollers) {
      if (item.group !== group) continue;
      motion.tween(ROLL_MS, (t) => {
        item.cell.textContent = item.render(t);
      }, { delay: delay + LINE_MS - ROLL_MS });
    }
  });
  if (rolling) for (const item of growth.rollers) item.cell.textContent = item.render(0);
  drawIn(quality, motion);

  // Okretanje telefona ili promjena širine prozora: grafikoni se crtaju ponovo, bez animacije.
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      const width = frameWidth();
      if (width === drawnWidth) return;
      drawnWidth = width;
      const nextTime = timeChart(bench, algos, width);
      time.el.replaceWith(nextTime.el);
      time = nextTime;
      const nextQuality = qualityChart(bench, algos, width);
      quality.replaceWith(nextQuality);
      quality = nextQuality;
    }).observe(body);
  }
}
