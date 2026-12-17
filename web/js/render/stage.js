// Platno: crta gradove, rute, grane i značke na canvasu. Jedino mjesto gdje su
// zadati stilovi linija. Boje se čitaju iz CSS promjenljivih pri svakom clear(),
// pa promjena teme ne traži ništa osim novog crtanja.

import { cssVar } from "../theme.js";
import { obstacles, placeLabels } from "./labels.js";
import { makeTransform, pixelRatio } from "./transform.js";

const DASH = [6, 5];
// [boja, debljina, crtice]; "accent" je boja grupe.
const STYLES = {
  route: ["--text-2", 1.5, null],
  "route-final": ["accent", 2.5, null],
  accent: ["accent", 1.5, null],
  "accent-thick": ["accent", 4, null],
  "accent-dashed": ["accent", 1.5, DASH],
  muted: ["--text-3", 1.5, null],
  "muted-dashed": ["--text-3", 1.5, DASH],
  faint: ["--line", 1, null],
};
// Završna ruta se podeblja od debljine obične rute do svoje: grow ide 0..1.
function finalWidth(grow) {
  const t = Number.isFinite(grow) ? Math.min(1, Math.max(0, grow)) : 1;
  return STYLES.route[1] + (STYLES["route-final"][1] - STYLES.route[1]) * t;
}
const COLOR_NAMES = ["--bg", "--surface", "--surface-2", "--line", "--text", "--text-2", "--text-3"];
const MAX_LABELS = 60;
const GRID_PX = 80;

export function createStage(canvas, { compact = false } = {}) {
  const g = canvas.getContext("2d");
  const pad = compact ? 12 : 28;
  const cityRadius = compact ? 2.5 : 4;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let view = { xmin: 0, xmax: 1.6, ymin: 0, ymax: 1 };
  let transform = makeTransform(view, 1, 1, pad);
  let points = [];
  let labels = [];
  let colors = {};
  let fonts = { mono: "monospace" };

  const rebuild = () => {
    transform = makeTransform(view, width, height, pad);
  };

  function readTheme() {
    colors = {};
    for (const name of COLOR_NAMES) colors[name] = cssVar(name, canvas);
    colors.accent = cssVar(`--g-${stage.group}`, canvas) || colors["--text"];
    fonts = { mono: cssVar("--font-mono", canvas) || "monospace" };
  }

  const color = (name) => colors[name] ?? name;

  // `group` zamjenjuje boju akcenta za jednu liniju (ruta stare grupe pri morfu).
  function pen(style, group = null) {
    const [name, lineWidth, dash] = STYLES[style] ?? STYLES.route;
    g.strokeStyle = (group && name === "accent" && cssVar(`--g-${group}`, canvas)) || color(name);
    g.lineWidth = style === "route-final" ? finalWidth(stage.finalGrow) : lineWidth;
    g.setLineDash(dash ?? []);
    g.lineCap = dash ? "butt" : "round";
    g.lineJoin = "round";
  }

  const screenOf = (city) => transform.toScreen(points[city][0], points[city][1]);

  function strokePath(screenPoints, closed) {
    if (screenPoints.length < 2) return;
    g.beginPath();
    g.moveTo(screenPoints[0][0], screenPoints[0][1]);
    for (let i = 1; i < screenPoints.length; i += 1) g.lineTo(screenPoints[i][0], screenPoints[i][1]);
    if (closed) g.closePath();
    g.stroke();
  }

  const valid = (city) => Number.isInteger(city) && city >= 0 && city < points.length;

  const stage = {
    compact,
    pad,
    group: "local",
    bigLabels: false, // školski primjer: slova su veća
    finalGrow: 1, // 0..1: koliko je završna ruta podebljana (trka je animira pri završetku)
    hover: -1, // grad pod pokazivačem: njegova oznaka je istaknuta i kad se ostale ne crtaju
    get width() {
      return width;
    },
    get height() {
      return height;
    },

    setView(next) {
      view = { ...next };
      rebuild();
    },
    setPoints(nextPoints, nextLabels = []) {
      points = nextPoints;
      labels = nextLabels;
    },
    // Uzima veličinu elementa i gustinu piksela (najviše MAX_PIXEL_RATIO); vraća true
    // ako se nešto promijenilo.
    resize() {
      const rect = canvas.getBoundingClientRect();
      const nextDpr = pixelRatio(window.devicePixelRatio);
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w === width && h === height && nextDpr === dpr) return false;
      width = w;
      height = h;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      rebuild();
      return true;
    },

    toScreen: (x, y) => transform.toScreen(x, y),
    toWorld: (px, py) => transform.toWorld(px, py),
    hitCity(px, py, radius = 10) {
      let best = -1;
      let bestDistance = radius;
      for (let i = 0; i < points.length; i += 1) {
        const [x, y] = screenOf(i);
        const distance = Math.hypot(x - px, y - py);
        if (distance <= bestDistance) {
          best = i;
          bestDistance = distance;
        }
      }
      return best;
    },

    clear() {
      readTheme();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      g.globalAlpha = 1;
    },
    grid() {
      g.strokeStyle = color("--surface-2");
      g.lineWidth = 1;
      g.setLineDash([]);
      g.beginPath();
      for (let x = GRID_PX + 0.5; x < width; x += GRID_PX) {
        g.moveTo(x, 0);
        g.lineTo(x, height);
      }
      for (let y = GRID_PX + 0.5; y < height; y += GRID_PX) {
        g.moveTo(0, y);
        g.lineTo(width, y);
      }
      g.stroke();
    },

    // Prozirnost svega što `draw` nacrta (0 do 1); poslije toga se vraća na 1.
    withAlpha(alpha, draw) {
      const a = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
      if (a <= 0) return;
      g.globalAlpha = a;
      try {
        draw();
      } finally {
        g.globalAlpha = 1;
      }
    },

    route(order, style, { closed = true, group = null } = {}) {
      const cities = order.filter(valid);
      pen(style, group);
      strokePath(cities.map(screenOf), closed && cities.length > 2);
      // Ruta kroz dva grada je jedna grana.
      if (closed && cities.length === 2) strokePath(cities.map(screenOf), false);
    },
    edges(pairs, style) {
      pen(style);
      g.beginPath();
      for (const [a, b] of pairs) {
        if (!valid(a) || !valid(b)) continue;
        const [ax, ay] = screenOf(a);
        const [bx, by] = screenOf(b);
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
      }
      g.stroke();
    },
    polyline(worldPoints, style, { closed = false, group = null } = {}) {
      pen(style, group);
      strokePath(worldPoints.map(([x, y]) => transform.toScreen(x, y)), closed);
    },
    polygon(worldPoints, { fill = null, stroke = null } = {}) {
      if (worldPoints.length < 3) return;
      g.beginPath();
      worldPoints.forEach(([x, y], i) => {
        const [px, py] = transform.toScreen(x, y);
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.closePath();
      if (fill) {
        g.fillStyle = fill.startsWith("--") ? cssVar(fill, canvas) : fill;
        g.fill();
      }
      if (stroke) {
        g.strokeStyle = stroke.startsWith("--") ? cssVar(stroke, canvas) : stroke;
        g.lineWidth = 1;
        g.setLineDash([]);
        g.stroke();
      }
    },

    cities({ dim = null, rings = null, small = false } = {}) {
      const radius = small ? 2.5 : cityRadius;
      g.setLineDash([]);
      for (const city of rings ?? []) {
        if (!valid(city)) continue;
        const [x, y] = screenOf(city);
        g.beginPath();
        g.arc(x, y, 8, 0, 2 * Math.PI);
        g.fillStyle = color("--surface");
        g.fill();
        g.strokeStyle = color("accent");
        g.lineWidth = 2;
        g.stroke();
      }
      for (let city = 0; city < points.length; city += 1) {
        const [x, y] = screenOf(city);
        g.beginPath();
        g.arc(x, y, radius, 0, 2 * Math.PI);
        g.fillStyle = color(dim?.has(city) ? "--text-3" : "--text");
        g.fill();
      }
    },
    // Oznake gradova. Svaka stoji tamo gdje ne prekriva drugi grad ni drugu oznaku
    // i ima obris boje panela, pa linije rute ne prolaze kroz cifre. Iznad
    // MAX_LABELS gradova crtaju se samo istaknuti gradovi i grad pod pokazivačem.
    labels({ strong = null } = {}) {
      const marked = new Set(strong ?? []);
      if (valid(stage.hover)) marked.add(stage.hover);
      const all = points.length <= MAX_LABELS;
      if (!all && marked.size === 0) return;
      const texts = points.map((_, city) => labels[city] ?? String(city));
      const screens = points.map((_, city) => screenOf(city));
      const placed = all ? placeLabels(screens, texts, { big: stage.bigLabels }) : null;
      g.textBaseline = "alphabetic";
      g.setLineDash([]);
      g.lineJoin = "round";
      g.lineWidth = 4;
      g.strokeStyle = color("--surface");
      for (let city = 0; city < points.length; city += 1) {
        const on = marked.has(city);
        if (!all && !on) continue;
        const [x, y] = screens[city];
        const at = placed ? placed[city] : { x: x + 10, y: y - 8, align: "left" };
        if (stage.bigLabels) g.font = `${on ? 600 : 500} 14px ${fonts.mono}`;
        else g.font = on ? `600 12px ${fonts.mono}` : `400 11px ${fonts.mono}`;
        g.textAlign = at.align;
        g.strokeText(texts[city], at.x, at.y);
        g.fillStyle = color(on ? "--text" : "--text-2");
        g.fillText(texts[city], at.x, at.y);
      }
    },
    // Pravougaonici gradova i njihovih oznaka (ekran), da ih značke zaobiđu.
    obstacles() {
      const texts = points.map((_, city) => labels[city] ?? String(city));
      const screens = points.map((_, city) => screenOf(city));
      return obstacles(screens, texts, { big: stage.bigLabels, labels: points.length <= MAX_LABELS });
    },

    // Značka. `anchor` je indeks grada ili [px, py] (sredina značke).
    // Stilovi: "accent" (okvir boje grupe), "muted" (okvir --line), "bare" (samo
    // tekst, u sredini) i "bare-left" (samo tekst, od tačke udesno).
    badge(anchor, text, style = "accent") {
      let x;
      let y;
      if (Array.isArray(anchor)) [x, y] = anchor;
      else if (valid(anchor)) {
        [x, y] = screenOf(anchor);
        y += 26;
      } else return;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      g.setLineDash([]);
      g.textBaseline = "middle";
      if (style === "bare" || style === "bare-left") {
        g.font = `400 ${style === "bare" ? 11 : 12}px ${fonts.mono}`;
        g.textAlign = style === "bare" ? "center" : "left";
        if (style === "bare") {
          // Podloga boje panela, da broj ostane čitljiv preko linija.
          const w = g.measureText(text).width + 6;
          g.fillStyle = color("--surface");
          g.fillRect(x - w / 2, y - 7, w, 14);
        }
        g.fillStyle = color(style === "bare" ? "--text-3" : "--text-2");
        g.fillText(text, x, y + 0.5);
        return;
      }
      const strongStyle = style !== "muted";
      g.font = `${strongStyle ? 600 : 400} 13px ${fonts.mono}`;
      const w = Math.ceil(g.measureText(text).width) + 18;
      const h = 26;
      const left = Math.round(Math.min(Math.max(x - w / 2, 8), Math.max(8, width - w - 8))) + 0.5;
      const top = Math.round(Math.min(Math.max(y - h / 2, 8), Math.max(8, height - h - 8))) + 0.5;
      g.beginPath();
      if (g.roundRect) g.roundRect(left, top, w, h, 2);
      else g.rect(left, top, w, h);
      g.fillStyle = color("--bg");
      g.fill();
      g.strokeStyle = color(strongStyle ? "accent" : "--line");
      g.lineWidth = 1;
      g.stroke();
      g.textAlign = "left";
      g.fillStyle = color(strongStyle ? "--text" : "--text-2");
      g.fillText(text, left + 9, top + h / 2 + 0.5);
    },

    // Tragovi feromona: debljina i prozirnost po vrijednosti.
    weightedEdges(matrix, max) {
      if (!(max > 0)) return;
      g.strokeStyle = color("accent");
      g.setLineDash([]);
      g.lineCap = "round";
      for (let a = 0; a < points.length; a += 1) {
        for (let b = a + 1; b < points.length; b += 1) {
          const value = Math.min(1, ((matrix[a]?.[b] ?? 0) + (matrix[b]?.[a] ?? 0)) / (2 * max));
          if (!(value > 0.03)) continue;
          const [ax, ay] = screenOf(a);
          const [bx, by] = screenOf(b);
          g.globalAlpha = 0.08 + 0.62 * value;
          g.lineWidth = 0.5 + 3.5 * value;
          g.beginPath();
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    },
  };
  return stage;
}
