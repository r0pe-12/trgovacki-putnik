// Zajedničko za module algoritama: dužine, grane, tekst i osnovno stanje.

import { formatInt, formatLength, plural } from "../../format.js";
import { badgeRect, badgeSize, obstacles, placeBadge } from "../labels.js";

// Dužina zatvorene rute.
export function routeLength(order, dist) {
  const n = order.length;
  if (n <= 1) return 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) total += dist(order[i], order[(i + 1) % n]);
  return total;
}

// Dužina otvorenog puta.
export function pathLength(path, dist) {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += dist(path[i - 1], path[i]);
  return total;
}

// Grane zatvorene rute: [[a, b], …].
export function edgeList(order) {
  const n = order.length;
  if (n < 2) return [];
  return order.map((city, i) => [city, order[(i + 1) % n]]);
}

// „A, C, E, B, D”; duže od `max` se skraćuje sa „…”.
export function labelList(order, labels, max = 12) {
  const names = order.slice(0, max).map((city) => labels[city] ?? String(city));
  if (order.length > max) names.push("…");
  return names.join(", ");
}

// „B”, „B i E”, „B, C i E”.
export function joinAnd(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} i ${names.at(-1)}`;
}

export function euclid(points) {
  return (a, b) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
}

export const citiesWord = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
export const WORK_NOTE = "osnovnih operacija";

// Polja koja sekcije čitaju bez znanja o algoritmu.
export function baseState(ctx) {
  return { ctx, n: ctx.n, step: null, work: 0, done: false, best: null };
}

// Zajednički dio apply(): posljednji korak, rad i završna ruta.
export function track(state, step) {
  state.step = step;
  state.work = step.work;
  if (step.type === "done") {
    state.done = true;
    state.best = { order: step.order, length: step.length };
  }
}

export const label = (state, city) => state.ctx.labels[city] ?? String(city);
export const names = (state, order, max) => labelList(order, state.ctx.labels, max);
export const len = (state, value) => formatLength(value, state.ctx.metric);
export const edgeName = (state, [a, b]) => `${label(state, a)}–${label(state, b)}`;

// Opis posljednjeg koraka (`done`). `tail` je rečenica svojstvena algoritmu.
export function describeDone(state, { exact = false, tail = "", line = "" } = {}) {
  const { order, length } = state.best;
  const route = names(state, order);
  const where = line ? ` Linija ${line}.` : "";
  if (state.n <= 3 || state.work === 0) {
    const title =
      state.n === 0
        ? "Gotovo. Nema gradova, pa nema ni rute."
        : `Gotovo. Ruta ${route} ima dužinu ${len(state, length)}.`;
    const why =
      state.n <= 3
        ? `Kroz ${citiesWord(state.n)} postoji samo jedna ruta, pa nemam šta da biram.`
        : "Svi gradovi su na istom mjestu, pa postoji samo jedna ruta dužine nula.";
    return { title, detail: why + where };
  }
  const title = exact
    ? `Gotovo. Najkraća ruta je ${route}, dužine ${len(state, length)}.`
    : `Gotovo. Ruta ${route} ima dužinu ${len(state, length)}.`;
  return { title, detail: (tail || "Algoritam je završio.") + where };
}

// Prije prvog koraka.
export function describeStart(title) {
  return { title, detail: "Pritisni „Pusti” ili „Korak naprijed”." };
}

// Zajedničko crtanje gradova i oznaka na kraju draw().
export function drawCities(stage, state, { rings = [], dim = null, strong = null } = {}) {
  stage.cities({ rings, dim, small: state.ctx.compact });
  if (!state.ctx.compact) stage.labels({ strong: strong ?? rings });
}

// Značke koje ne prekrivaju gradove, njihove oznake ni jedna drugu. Vraća funkciju
// put(anchor, text, style): `anchor` je željena sredina značke u koordinatama ekrana.
export function badgePlacer(stage, state) {
  const own = stage.obstacles?.();
  const { points, labels } = state.ctx;
  const avoid = Array.isArray(own)
    ? own
    : obstacles(points.map(([x, y]) => stage.toScreen(x, y)), labels, { big: stage.bigLabels === true });
  // Gore je natpis platna, dolje legenda.
  const bounds = [8, 40, stage.width - 8, stage.height - 72];
  return (anchor, text, style) => {
    const size = badgeSize(text);
    const at = placeBadge(anchor, size, avoid, bounds);
    avoid.push(badgeRect(at, size));
    stage.badge(at, text, style);
  };
}

// Tačka na duži a → b za t ∈ [0, 1], u koordinatama svijeta.
export function lerpPoint(points, a, b, t) {
  const [ax, ay] = points[a];
  const [bx, by] = points[b];
  return [ax + (bx - ax) * t, ay + (by - ay) * t];
}

export const progress = (fx) => (fx && !fx.instant && Number.isFinite(fx.t) ? fx.t : 1);
