// Sekcija „Uvod”: snimljene zamjene 2-opta (web/data/intro-steps.json) raspetljavaju rutu
// u pozadini. Crta sama, bez modula algoritma i bez motora, pa kreće prije Pythona.

import { formatInt, formatNum } from "../format.js";
import { GROUPS, groupMark } from "../groups.js";
import { pixelRatio } from "../render/transform.js";

export const HIGHLIGHT_MS = 60;
export const MORPH_MS = 120;
export const SWAP_MS = HIGHLIGHT_MS + MORPH_MS;
export const REST_MS = 3000;
const MAX_DT_MS = 100;
const WORLD_WIDTH = 1.6;
const GRID_PX = 120;

// Ispod 1024 px uvod i kraj slažu platno i kartušu jedno ispod drugog (responsive.css).
export function stackedLayout() {
  return typeof matchMedia === "function" && matchMedia("(max-width: 1023px)").matches;
}

// Stanje animacije u trenutku timeMs. `order` i `length` su ruta prije zamjene swapIndex
// (u mirovanju konačna ruta); ciklus se ponavlja.
export function introFrame(data, timeMs) {
  const count = data.swaps.length;
  const cycle = count * SWAP_MS + REST_MS;
  const time = Number.isFinite(timeMs) && timeMs > 0 ? timeMs % cycle : 0;
  if (time >= count * SWAP_MS) {
    const last = data.swaps[count - 1];
    return {
      swapIndex: count,
      phase: "rest",
      t: (time - count * SWAP_MS) / REST_MS,
      order: last ? last.order : data.initial,
      length: data.final_length,
    };
  }
  const swapIndex = Math.floor(time / SWAP_MS);
  const local = time - swapIndex * SWAP_MS;
  const before = swapIndex === 0 ? null : data.swaps[swapIndex - 1];
  const highlight = local < HIGHLIGHT_MS;
  return {
    swapIndex,
    phase: highlight ? "highlight" : "morph",
    t: highlight ? local / HIGHLIGHT_MS : (local - HIGHLIGHT_MS) / MORPH_MS,
    order: before ? before.order : data.initial,
    length: before ? before.length : data.initial_length,
  };
}

// Dužina rute u očitavanju i u tekstu kraja: isti zapis na oba mjesta.
export function routeLengthText(x) {
  return formatNum(x, 2);
}

let dataPromise = null;
// Snimak dijele uvod i kraj; učitava se jednom.
export function loadIntroData() {
  dataPromise ??= fetch(new URL("../../data/intro-steps.json", import.meta.url)).then((response) => {
    if (!response.ok) throw new Error(`intro-steps.json: ${response.status}`);
    return response.json();
  });
  return dataPromise;
}

export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `assets/icons.svg#i-${name}`);
  svg.append(use);
  return svg;
}

// Očitavanje rute: redovi [nadnaslov, vrijednost]; vraća elemente vrijednosti.
export function readout(labels) {
  const root = el("dl", "route-readout");
  const values = labels.map((label) => {
    const value = el("dd", "");
    root.append(el("div", "", el("dt", "eyebrow", label), value));
    return value;
  });
  return { root, values };
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// Platno sa mrežom, rutom i gradovima. `area(w, h)` → { x, y, w, h } u koji se razvlači svijet.
export function createRouteView(canvas, { data, area, lineWidth = 1.75, trace = false }) {
  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let last = null;
  let screen = [];

  function resize() {
    const box = canvas.getBoundingClientRect();
    const ratio = pixelRatio(window.devicePixelRatio);
    width = box.width;
    height = box.height;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const a = area(width, height);
    screen = data.points.map(([x, y]) => [a.x + (x / WORLD_WIDTH) * a.w, a.y + (1 - y) * a.h]);
    if (last) draw(last);
  }

  function path(points, closed) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    if (closed) ctx.closePath();
    ctx.stroke();
  }

  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

  function draw(frame) {
    last = frame;
    // Boje se čitaju pri svakom crtanju, pa promjena teme ne traži ništa drugo.
    const style = getComputedStyle(canvas);
    const color = (name) => style.getPropertyValue(name).trim();
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.strokeStyle = color("--line-soft");
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = GRID_PX + 0.5; x < width; x += GRID_PX) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = GRID_PX + 0.5; y < height; y += GRID_PX) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    if (trace) {
      ctx.strokeStyle = color("--line");
      path(data.initial.map((i) => screen[i]), true);
    }

    ctx.strokeStyle = color("--g-local");
    ctx.lineWidth = lineWidth;
    const swap = frame.phase === "rest" ? null : data.swaps[frame.swapIndex];
    if (!swap && frame.reveal !== undefined && frame.reveal < 1) {
      // Ruta se iscrtava jednim potezom: samo dio dužine, od prvog grada u redosljedu.
      const loop = [...frame.order, frame.order[0]].map((i) => screen[i]);
      const lengths = loop.slice(1).map((p, i) => Math.hypot(p[0] - loop[i][0], p[1] - loop[i][1]));
      let left = lengths.reduce((sum, x) => sum + x, 0) * Math.max(0, frame.reveal);
      const shown = [loop[0]];
      for (let i = 0; i < lengths.length && left > 0; i += 1) {
        shown.push(left >= lengths[i] ? loop[i + 1] : mix(loop[i], loop[i + 1], left / lengths[i]));
        left -= lengths[i];
      }
      if (shown.length > 1) path(shown, false);
    } else if (!swap) {
      path(frame.order.map((i) => screen[i]), true);
    } else {
      // Grane a–b i c–d nestaju: krajevi b i c klize jedan ka drugom (a–c i b–d nastaju).
      const [[a, b], [c, d]] = swap.edges;
      const removed = (x, y) => (x === a && y === b) || (x === b && y === a) || (x === c && y === d) || (x === d && y === c);
      const order = frame.order;
      ctx.beginPath();
      for (let i = 0; i < order.length; i += 1) {
        const x = order[i];
        const y = order[(i + 1) % order.length];
        if (removed(x, y)) continue;
        ctx.moveTo(screen[x][0], screen[x][1]);
        ctx.lineTo(screen[y][0], screen[y][1]);
      }
      ctx.stroke();
      const t = frame.phase === "morph" ? frame.t : 0;
      ctx.lineWidth = 4 - (4 - lineWidth) * t;
      path([screen[a], mix(screen[b], screen[c], t)], false);
      path([mix(screen[c], screen[b], t), screen[d]], false);
    }

    ctx.fillStyle = color("--text");
    ctx.beginPath();
    for (const [x, y] of screen) {
      ctx.moveTo(x + 3, y);
      ctx.arc(x, y, 3, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Promjena veličine i teme ponovo crta posljednju sličicu (važno kad petlja stoji).
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(() => last && draw(last)).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  resize();
  return { draw, resize };
}

export async function mount(section, app) {
  const body = section.querySelector(".section-body") ?? section;
  section.querySelector(".section-head")?.classList.add("visually-hidden");

  const legend = el("ul", "hero-legend");
  for (const group of GROUPS) legend.append(el("li", "", groupMark(group.key, 10), group.short));
  const open = el("a", "btn-primary", icon("arrow-down"), "Otvori laboratoriju");
  open.href = "#laboratorija";
  const race = el("a", "btn-secondary", "Pogledaj trku");
  race.href = "#trka";
  const card = el("div", "cartouche hero-card",
    el("p", "eyebrow", "Studentski projekat · Strukture podataka"),
    el("h1", "hero-title", "Trgovački putnik"),
    el("p", "hero-lead", "Devet algoritama traži najkraću rutu kroz iste gradove. Postavi gradove, pusti algoritam i gledaj kako ruta nastaje korak po korak. Isti Python kod radi u terminalu i ovdje, u browseru."),
    el("div", "hero-actions", open, race),
    legend);
  const canvas = el("canvas", "route-canvas");
  canvas.setAttribute("aria-hidden", "true");
  const read = readout(["2-opt · zamjena", "Dužina rute", "Početna · konačna"]);
  const hero = el("div", "hero", canvas, el("div", "hero-inner", card, read.root));
  body.append(hero);
  read.root.hidden = true;
  // Naslov ulazi jednom, zatim tekst i dugmad.
  app.motion?.stagger(card.children, { each: 80, distance: 16, duration: 600 });

  let data;
  try {
    data = await loadIntroData();
  } catch (error) {
    console.error("intro-steps.json se nije učitao", error);
    return; // kartuša ostaje, pozadina je prazna
  }
  const count = data.swaps.length;
  const view = createRouteView(canvas, {
    data,
    trace: true,
    // Na složenom rasporedu (telefon, tablet) platno je traka iznad kartuše, pa su margine manje.
    area: (w, h) => (stackedLayout()
      ? { x: 24, y: 24, w: Math.max(1, w - 48), h: Math.max(1, h - 48) }
      : { x: 64, y: 48, w: Math.max(1, w - 128), h: Math.max(1, h - 96) }),
  });
  read.root.hidden = false;
  setText(read.values[2], `${routeLengthText(data.initial_length)} · ${routeLengthText(data.final_length)}`);

  let shownLength = null;
  const show = (time) => {
    const frame = introFrame(data, time);
    view.draw(frame);
    const done = frame.phase === "morph" ? frame.swapIndex + 1 : frame.swapIndex;
    const length = frame.phase === "morph" ? data.swaps[frame.swapIndex].length : frame.length;
    setText(read.values[0], `${formatInt(done)} / ${formatInt(count)}`);
    if (length !== shownLength) {
      shownLength = length;
      if (app.motion) app.motion.roll(read.values[1], length, { format: routeLengthText, duration: MORPH_MS });
      else setText(read.values[1], routeLengthText(length));
    }
  };

  // Petlja teče samo dok je sekcija u prikazu; razmak između sličica je ograničen,
  // pa povratak u tab ne preskače dio animacije.
  const restAt = count * SWAP_MS;
  let time = 0;
  let visible = false;
  let running = false;
  let previous = 0;
  const tick = (now) => {
    if (!visible || app.motion?.reduced) {
      running = false;
      if (app.motion?.reduced) show(restAt);
      return;
    }
    time += Math.min(Math.max(now - previous, 0), MAX_DT_MS);
    previous = now;
    show(time);
    requestAnimationFrame(tick);
  };
  const start = () => {
    if (running || !visible) return;
    if (app.motion?.reduced) return show(restAt);
    running = true;
    previous = performance.now();
    requestAnimationFrame(tick);
  };
  show(app.motion?.reduced ? restAt : 0);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    start();
  }).observe(hero);
}
