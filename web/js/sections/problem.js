// Sekcija „Problem”: tekst, školski primjer, brojač mogućih ruta i primjene.

import { renderRefs } from "../content.js";
import { digitCount, formatDuration, formatInt, formatNum, plural, routeCount } from "../format.js";
import { el } from "./intro.js";

const MIN_N = 4;
const MAX_N = 25;
const START_N = 12;
const LADDER = [5, 8, 10, 12, 15, 20];
const LADDER_DIGITS = digitCount(routeCount(LADDER[LADDER.length - 1])); // 17
const ROUTES_PER_SECOND = 1e6;
const EDGE_MS = 150;
const COUNT_MS = 500; // odvrtanje brojača ruta
const BAR_MS = 300; // rast stupca u ljestvici
const COUNT_SIZE = 112; // px; smanjuje se da broj stane u kolonu
const MONO_ADVANCE = 0.6 - 4 / COUNT_SIZE; // širina znaka u em, sa razmakom slova
const SVG_NS = "http://www.w3.org/2000/svg";

const cities = (n) => plural(n, "grad", "grada", "gradova");

function svg(name, attrs) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

// Školski primjer: optimalna ruta se iscrta granu po granu kad panel prvi put uđe u prikaz.
function schoolPanel(school, motion) {
  const { points, names, optimal } = school;
  const box = { width: 300, height: 218, pad: 26 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [xmin, xmax, ymin, ymax] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Ista razmjera po obje ose, crtež u sredini polja.
  const scale = Math.min((box.width - 2 * box.pad) / (xmax - xmin || 1), (box.height - 2 * box.pad) / (ymax - ymin || 1));
  const ox = (box.width - (xmax - xmin) * scale) / 2;
  const oy = (box.height - (ymax - ymin) * scale) / 2;
  const at = (i) => [ox + (points[i][0] - xmin) * scale, box.height - oy - (points[i][1] - ymin) * scale];

  const order = optimal.order;
  const letters = order.map((i) => names[i]);
  const drawing = svg("svg", {
    class: "school-svg",
    viewBox: `0 0 ${box.width} ${box.height}`,
    role: "img",
    "aria-label": `Najkraća ruta školskog primjera: ${letters.join(", ")} i nazad u ${letters[0]}.`,
  });
  order.forEach((city, k) => {
    const [x1, y1] = at(city);
    const [x2, y2] = at(order[(k + 1) % order.length]);
    const line = svg("line", { class: "school-edge", x1, y1, x2, y2, pathLength: 1 });
    line.style.transitionDelay = `${k * EDGE_MS}ms`;
    drawing.append(line);
  });
  points.forEach((_, i) => {
    const [cx, cy] = at(i);
    const label = svg("text", { class: "school-label", x: cx + 10, y: cy - 8 });
    label.textContent = names[i];
    drawing.append(svg("circle", { class: "school-city", cx, cy, r: 4 }), label);
  });

  const n = points.length;
  const routes = routeCount(n);
  const facts = el("div", "school-facts",
    el("p", "eyebrow", "Školski primjer"),
    el("p", "", `${formatInt(n)} ${cities(n)}`),
    el("p", "", `${formatInt(routes)} ${plural(routes, "ruta", "rute", "ruta")}`),
    el("p", "", `najkraća ${formatNum(optimal.length, 2)}`),
    el("p", "school-order", letters.join(" ")));
  const panel = el("div", "panel school", drawing, facts);

  if (motion?.reduced || typeof IntersectionObserver === "undefined") {
    drawing.classList.add("is-drawn", "is-instant");
  } else {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      drawing.classList.add("is-drawn");
    }, { threshold: 0.5 });
    observer.observe(panel);
  }
  return panel;
}

function counter(motion) {
  const title = el("p", "eyebrow");
  const number = el("p", "route-count");
  const input = el("input", "");
  Object.assign(input, { type: "range", min: String(MIN_N), max: String(MAX_N), step: "1", value: String(START_N) });
  input.setAttribute("aria-label", "Broj gradova");
  const value = el("span", "slider-value");
  const slider = el("div", "problem-slider",
    el("label", "slider", el("span", "", "Broj gradova"), input, value),
    el("span", "problem-range", `od ${MIN_N} do ${MAX_N}`));

  const table = el("table", "table ladder");
  const headRow = el("tr", "", el("th", "", "Gradova"), el("th", "num", "Mogućih ruta"), el("th", "", "Broj cifara (logaritamska skala)"));
  for (const th of headRow.children) th.scope = "col";
  const tbody = el("tbody", "");
  const rows = new Map();
  for (const n of LADDER) {
    const routes = routeCount(n);
    const digits = digitCount(routes);
    const bar = el("span", "ladder-bar");
    bar.style.width = `${(digits / LADDER_DIGITS) * 100}%`;
    const row = el("tr", "",
      el("td", "num ladder-n", formatInt(n)),
      el("td", "num", formatInt(routes)),
      el("td", "", el("span", "ladder-track", bar, el("span", "ladder-digits", formatInt(digits)))));
    rows.set(n, row);
    tbody.append(row);
  }
  table.append(el("thead", "", headRow), tbody);
  const note = el("p", "problem-note");
  const root = el("div", "problem-count", title, number, slider, table, note);

  const bars = new Map();
  for (const [n, row] of rows) bars.set(n, row.querySelector(".ladder-bar"));
  let shownLog = null; // log10 broja koji je na ekranu
  let countAnim = null;
  let barAnim = null;
  // Cifre se odvrte do nove vrijednosti; međuvrijednosti idu po logaritmu, jer broj raste faktorijelno.
  const rollCount = (n) => {
    const target = routeCount(n);
    const toLog = Math.log10(Number(target));
    const fromLog = shownLog ?? toLog;
    countAnim?.cancel();
    countAnim = (motion?.tween ?? ((ms, cb) => cb(1)))(fromLog === toLog ? 0 : COUNT_MS, (t) => {
      shownLog = fromLog + (toLog - fromLog) * t;
      number.textContent = formatInt(t >= 1 ? target : BigInt(Math.round(10 ** shownLog)));
      fit();
    });
  };
  // Stubac izabranog reda naraste s lijeva.
  const growBar = (n) => {
    const bar = bars.get(n);
    barAnim?.cancel();
    for (const other of bars.values()) other.style.transform = "";
    if (!bar || !motion) return;
    bar.style.transformOrigin = "0 50%";
    barAnim = motion.tween(BAR_MS, (t) => {
      bar.style.transform = t >= 1 ? "" : `scaleX(${t})`;
    });
  };
  let selected = null;
  const seconds = (n) => Number(routeCount(n)) / ROUTES_PER_SECOND;
  const fit = () => {
    const width = root.clientWidth;
    if (!width) return;
    const size = Math.min(COUNT_SIZE, width / (number.textContent.length * MONO_ADVANCE));
    number.style.fontSize = `${Math.floor(size)}px`;
  };
  const update = () => {
    const n = Number(input.value);
    title.textContent = `Mogućih ruta za ${formatInt(n)} ${cities(n)}`;
    rollCount(n);
    if (selected !== null && selected !== n) growBar(n);
    selected = n;
    value.textContent = formatInt(n);
    input.style.setProperty("--fill", `${((n - MIN_N) / (MAX_N - MIN_N)) * 100}%`);
    for (const [rowN, row] of rows) row.classList.toggle("is-highlighted", rowN === n);
    let text = `Računar koji provjeri milion ruta u sekundi završio bi ${formatInt(n)} ${cities(n)} za ${formatDuration(seconds(n))}`;
    if (n !== 20) text += `, a 20 gradova za ${formatDuration(seconds(20))}`;
    note.textContent = `${text}.`;
  };
  input.addEventListener("input", update);
  new ResizeObserver(fit).observe(root);
  update();
  return root;
}

function applications(content) {
  const list = el("ul", "problem-apps-list");
  for (const app of content.problem.applications) {
    const text = el("p", "", `${app.text} `);
    text.append(renderRefs(content, app.sources));
    list.append(el("li", "", el("h3", "", app.name), text));
  }
  return el("div", "problem-apps",
    el("p", "problem-purpose", content.problem.purpose),
    el("p", "eyebrow", "Gdje se ovaj problem sreće"),
    list);
}

export async function mount(section, app) {
  const body = section.querySelector(".section-body") ?? section;
  const text = el("div", "problem-text",
    el("p", "problem-lede", "Trgovac kreće iz svog grada, mora posjetiti sve ostale i vratiti se. Zna udaljenost između svaka dva grada. Kojim redom da ide da bi prešao najmanje?"),
    el("p", "", "Zadatak je lako izreći, a teško riješiti: broj mogućih ruta raste brže od svake stepene funkcije. Za n gradova ima ih (n − 1)! / 2, jer je svejedno odakle se kreće i u kom smjeru se ide."),
    el("p", "", "Zato postoje dvije vrste algoritama. Tačni uvijek nađu najkraću rutu, ali samo za mali broj gradova. Ostali rade brzo i za hiljade gradova, a rutu nađu približno."));
  if (app.registry?.school) text.append(schoolPanel(app.registry.school, app.motion));
  const count = counter(app.motion);
  body.append(el("div", "problem-top", text, count));
  app.motion?.reveal(count, { delay: 120 }); // kolone ulaze jedna za drugom
  if (app.content?.problem) body.append(applications(app.content));
}
