// Gotovi rasporedi gradova za laboratoriju. Svijet je x ∈ [0, 1.6], y ∈ [0, 1];
// na užem ili širem platnu (telefon, tablet) širina svijeta prati platno (worldWidthFor).

import { fitView } from "./render/transform.js";

export const WORLD_VIEW = { xmin: 0, xmax: 1.6, ymin: 0, ymax: 1 };
const WORLD_WIDTH = WORLD_VIEW.xmax;

// Gradovi ne stoje uz ivicu, da natpis i legenda na platnu ostanu čitljivi.
const EDGE = 0.08;
const boxFor = (width) => ({ xmin: EDGE, xmax: width - EDGE, ymin: 0.11, ymax: 0.88 });

// Širina svijeta (visina je 1) za platno date veličine. Na rasporedu za računar
// je uvijek 1,6, kao u dizajnu. Na telefonu i tabletu platno ima drugi oblik, pa
// gotovi rasporedi prate njegov odnos stranica: uspravno platno dobija uži svijet
// i gradovi ga popune, umjesto da se zbiju u traku po sredini.
export function worldWidthFor({ width, height, pad = 0, adaptive = false }) {
  const w = width - 2 * pad;
  const h = height - 2 * pad;
  if (!adaptive || !(w > 0 && h > 0)) return WORLD_WIDTH;
  return Math.min(2.4, Math.max(0.8, Math.round((w / h) * 20) / 20));
}

export function viewFor(width = WORLD_WIDTH) {
  return { xmin: 0, xmax: width, ymin: 0, ymax: 1 };
}

// Mali generator (mulberry32): isto sjeme daje isti raspored u svakom browseru.
function rng(seed) {
  let a = (Math.trunc(Number(seed) || 0) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// Nasumične tačke; novi grad se ne stavlja preblizu postojećem dok ima mjesta.
export function randomLayout(n = 24, seed = 1, width = WORLD_WIDTH) {
  const random = rng(seed);
  const points = [];
  const BOX = boxFor(width);
  const gap = Math.min(0.09, 0.55 / Math.sqrt(Math.max(n, 1))) * Math.sqrt(width / WORLD_WIDTH);
  for (let i = 0; i < n; i += 1) {
    let best = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const x = BOX.xmin + random() * (BOX.xmax - BOX.xmin);
      const y = BOX.ymin + random() * (BOX.ymax - BOX.ymin);
      best = [x, y];
      if (points.every(([px, py]) => Math.hypot(px - x, py - y) >= gap)) break;
    }
    points.push(best);
  }
  return points;
}

export function circleLayout(n = 12, width = WORLD_WIDTH) {
  const cx = width / 2;
  const cy = (WORLD_VIEW.ymin + WORLD_VIEW.ymax) / 2;
  const radius = Math.min(0.37, width / 2 - EDGE);
  return Array.from({ length: n }, (_, i) => {
    const angle = Math.PI / 2 - (2 * Math.PI * i) / n;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });
}

// Nekoliko gomila gradova: sredine nasumične, gradovi rasuti oko njih.
export function clusterLayout(n = 30, seed = 1, width = WORLD_WIDTH) {
  const random = rng(seed);
  const count = 4;
  const centres = [];
  const BOX = boxFor(width);
  const span = width - 0.5; // sredine gomila stoje 0,25 od ivice
  // U užem svijetu gomile su bliže, pa koriste više visine i traže se strpljivije.
  const narrow = width < WORLD_WIDTH;
  const rise = narrow ? 0.58 : 0.5;
  const apart = Math.min(0.38, 0.76 * Math.min(span, rise));
  for (let c = 0; c < count; c += 1) {
    let best = null;
    for (let attempt = 0; attempt < (narrow ? 200 : 30); attempt += 1) {
      best = [0.25 + random() * span, (1 - rise) / 2 + random() * rise];
      if (centres.every(([x, y]) => Math.hypot(x - best[0], y - best[1]) >= apart)) break;
    }
    centres.push(best);
  }
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const [cx, cy] = centres[i % count];
    // Zbir dva ravnomjerna broja daje gušću sredinu gomile.
    const radius = 0.13 * (random() + random()) * 0.5 + 0.015;
    const angle = random() * 2 * Math.PI;
    points.push([
      clamp(cx + radius * Math.cos(angle), BOX.xmin, BOX.xmax),
      clamp(cy + radius * Math.sin(angle), BOX.ymin, BOX.ymax),
    ]);
  }
  return points;
}

// Školski primjer: tačke i slova iz registra, pogled uklopljen oko njih.
export function schoolLayout(registry, width = WORLD_WIDTH) {
  const points = registry.school.points.map(([x, y]) => [x, y]);
  const aspect = width / (WORLD_VIEW.ymax - WORLD_VIEW.ymin);
  return { points, labels: [...registry.school.names], view: fitView(points, aspect, 0.18) };
}
