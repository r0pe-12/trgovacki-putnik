// Račun grafikona bez DOM-a: skale, podioci, putanje i čitanje podataka mjerenja.

import { formatNum } from "../format.js";

// f(x) linearno po log10(x).
export function logScale(dMin, dMax, rMin, rMax) {
  const a = Math.log10(dMin);
  const span = Math.log10(dMax) - a;
  return (x) => (span === 0 ? rMin : rMin + ((Math.log10(x) - a) / span) * (rMax - rMin));
}

export function linearScale(dMin, dMax, rMin, rMax) {
  const span = dMax - dMin;
  return (x) => (span === 0 ? rMin : rMin + ((x - dMin) / span) * (rMax - rMin));
}

// Stepeni broja 10 između min i max (uključivo).
export function decadeTicks(min, max) {
  const ticks = [];
  const last = Math.floor(Math.log10(max) + 1e-9);
  for (let e = Math.ceil(Math.log10(min) - 1e-9); e <= last; e += 1) ticks.push(10 ** e);
  return ticks;
}

// Vrijeme sa jedinicom i najviše tri značajne cifre: „1 µs”, „100 ms”, „55,2 s”.
export function formatTime(seconds) {
  const [value, unit] =
    seconds < 0.9995e-3 ? [seconds * 1e6, "µs"] : seconds < 0.9995 ? [seconds * 1e3, "ms"] : [seconds, "s"];
  const decimals = value >= 99.95 ? 0 : value >= 9.995 ? 1 : 2;
  const text = formatNum(value, decimals);
  return `${text.includes(",") ? text.replace(/,?0+$/, "") : text} ${unit}`;
}

const coord = (v) => String(Math.round(v * 100) / 100);

// [[x, y], …] → "M…L…"
export function linePath(points) {
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${coord(x)},${coord(y)}`).join("");
}

// Sortirani parovi [x, y] jednog algoritma.
export function seriesFor(rows, algo, xKey, yKey) {
  return rows
    .filter((row) => row.algo === algo)
    .map((row) => [row[xKey], row[yKey]])
    .sort((p, q) => p[0] - q[0]);
}

// Koliko se posljednjih odnosa uzima; ista definicija je u README-u („Rezultati mjerenja”).
export const RATIO_ROWS = 4;

// Raspon izmjerenih odnosa t(n+1)/t(n) na najvećim veličinama (posljednjih RATIO_ROWS
// redova); nFrom i nTo su prvo i posljednje n. null kad algoritam nema takav red.
export function ratioRange(growth, algo) {
  const rows = growth
    .filter((g) => g.algo === algo && g.kind === "ratio")
    .sort((a, b) => a.n_from - b.n_from)
    .slice(-RATIO_ROWS);
  if (rows.length === 0) return null;
  const values = rows.map((g) => g.value);
  return { min: Math.min(...values), max: Math.max(...values), nFrom: rows[0].n_from, nTo: rows.at(-1).n_from };
}

export function exponentOf(growth, algo) {
  const row = growth.find((g) => g.algo === algo && g.kind === "exponent");
  return row ? row.value : null;
}

// Najmanji pozitivan višekratnik koraka koji nije manji od x.
export function niceCeil(x, step) {
  return Math.max(step, Math.ceil(x / step - 1e-9) * step);
}

// Razmiče oznake na najmanje `gap`, čuva redosljed i ostaje u [min, max] koliko može.
// Vraća nove položaje istim redom kao ulaz.
export function spreadLabels(positions, gap, min, max) {
  const order = positions.map((_, i) => i).sort((a, b) => positions[a] - positions[b]);
  const out = new Array(positions.length);
  let prev = -Infinity;
  for (const i of order) {
    out[i] = Math.max(positions[i], prev + gap, min);
    prev = out[i];
  }
  let next = Infinity;
  for (let k = order.length - 1; k >= 0; k -= 1) {
    const i = order[k];
    out[i] = Math.min(out[i], next - gap, max);
    next = out[i];
  }
  return out;
}

// Opis računara iz benchmarks.json (platform.platform(), arhitektura, broj jezgara)
// u čitljivom obliku; oblik koji ne prepozna vraća neizmijenjen.
export function machineLabel(machine) {
  const text = String(machine ?? "");
  const match = /^macOS-(\d+(?:\.\d+)*)-[^,]*,\s*(\w+)/.exec(text);
  if (!match) return text;
  return match[2] === "arm64" ? `Apple silicon, macOS ${match[1]}` : `macOS ${match[1]}, ${match[2]}`;
}

// Polje grafikona. Bez širine vraća mjere iz dizajna (SVG se skalira sa kolonom).
// Sa širinom okvira (telefon, tablet) grafikon se crta 1 : 1, pa slova ostaju
// iste veličine i kad je okvir uzak; `narrow` znači da nema mjesta za natpise u polju.
const NARROW_BELOW = 560;
export function plotFor(kind, width = null) {
  const fitted = Number.isFinite(width) && width > 0;
  const narrow = fitted && width < NARROW_BELOW;
  if (kind === "quality") {
    // Širina za ime i vrijednost uz kraj linije; u okviru tačne širine najduži par ne
    // smije izaći iz kolone, pa je margina šira nego u dizajnu za računar.
    const right = narrow ? 12 : fitted ? 200 : 176;
    const base = { left: 44, top: 12, width: 500, height: narrow ? 220 : 240, right, bottom: 46, narrow, fitted };
    return fitted ? { ...base, width: Math.max(120, width - base.left - right) } : base;
  }
  const base = { left: 58, top: 12, width: 820, height: 400, right: 24, bottom: 58, narrow, fitted };
  if (!fitted) return base;
  const left = 50;
  const right = 12;
  return { ...base, left, right, width: Math.max(160, width - left - right), height: narrow ? 300 : 380 };
}
