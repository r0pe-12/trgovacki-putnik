// Simulirano kaljenje: nasumične zamjene dvije grane; lošija ruta se prihvata sa
// vjerovatnoćom koja pada kako temperatura opada.

import { formatInt, formatNum, formatPercent } from "../../format.js";
import {
  WORK_NOTE,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  edgeName,
  len,
  names,
  track,
} from "./common.js";

const MAX_CURVE = 400; // najviše tačaka krive; kad se popuni, prorjeđuje se na pola
const INSET = { width: 220, height: 80, margin: 16, top: 48, pad: 8, thermo: 8, gap: 10 };
// Podrazumijevane vrijednosti paketa, kad ih sekcija ne zada.
const T0_FACTOR = 1;
const T_END_FACTOR = 0.001;

function meanEdge(ctx) {
  let total = 0;
  let count = 0;
  for (let a = 0; a < ctx.n; a += 1) {
    for (let b = a + 1; b < ctx.n; b += 1) {
      total += ctx.dist(a, b);
      count += 1;
    }
  }
  return count > 0 ? total / count : 0;
}

function temp(value) {
  const size = Math.abs(value);
  return formatNum(value, size >= 10 ? 1 : size >= 1 ? 2 : size >= 0.01 ? 3 : 4);
}

// Vjerovatnoća prihvatanja lošijeg poteza, u procentima.
const chance = (delta, t) => (t > 0 ? Math.exp(-delta / t) * 100 : 0);

function record(state) {
  const point = {
    moves: state.moves,
    current: state.current.length,
    best: state.best ? state.best.length : state.current.length,
  };
  const last = state.curve.at(-1);
  if (last && last.moves === point.moves) {
    state.curve[state.curve.length - 1] = point;
    return;
  }
  state.curve.push(point);
  if (state.curve.length > MAX_CURVE) {
    const end = state.curve.length - 1;
    state.curve = state.curve.filter((_, i) => i % 2 === 0 || i === end);
  }
}

// Udio visine termometra: po logaritmu temperature, između početne i krajnje.
function level(state) {
  const { tMax, tMin, temperature } = state;
  if (state.done) return 0;
  if (!(temperature > 0) || !(tMax > tMin) || !(tMin > 0)) return 0;
  const share = (Math.log(temperature) - Math.log(tMin)) / (Math.log(tMax) - Math.log(tMin));
  return Math.min(Math.max(share, 0), 1);
}

// Gornji lijevi ugao umetka: dolje desno, osim kad su tamo gradovi; tada ugao sa
// najmanje gradova (gore desno ili gore lijevo, ispod natpisa platna; dolje
// lijevo je legenda). Zavisi samo od gradova, pa se tokom pokretanja ne seli.
function insetCorner(stage, state) {
  const { width, height, margin, top: under } = INSET;
  const right = stage.width - margin - width;
  const corners = [[right, stage.height - margin - height], [right, under], [margin, under]];
  let best = corners[0];
  let fewest = Infinity;
  for (const corner of corners) {
    let inside = 0;
    for (const [wx, wy] of state.ctx.points) {
      const [x, y] = stage.toScreen(wx, wy);
      // Uz ivicu umetka se računa i oznaka grada.
      if (x > corner[0] - 24 && x < corner[0] + width + 8 && y > corner[1] - 8 && y < corner[1] + height + 16) inside += 1;
    }
    if (inside < fewest) {
      fewest = inside;
      best = corner;
    }
  }
  return best;
}

// Umetak: kriva trenutne i najbolje dužine i termometar.
function drawInset(stage, state) {
  const { width, height, margin, pad, thermo, gap } = INSET;
  if (stage.width < width + 2 * margin || stage.height < height + 2 * margin) return;
  const [left, top] = insetCorner(stage, state);
  const world = (px, py) => stage.toWorld(px, py);
  const box = (x0, y0, x1, y1) => [world(x0, y0), world(x1, y0), world(x1, y1), world(x0, y1)];
  stage.polygon(box(left, top, left + width, top + height), { fill: "--bg", stroke: "--line" });

  // Termometar uz desnu ivicu.
  const tx1 = left + width - pad;
  const tx0 = tx1 - thermo;
  const ty0 = top + pad;
  const ty1 = top + height - pad;
  const filled = ty1 - (ty1 - ty0) * level(state);
  if (ty1 - filled >= 1) {
    stage.polygon(box(tx0, filled, tx1, ty1), { fill: `--g-${stage.group}` });
  }
  stage.polygon(box(tx0, ty0, tx1, ty1), { stroke: "--text-3" });

  // Kriva: vodoravno potezi, uspravno dužina.
  const curve = state.curve;
  if (curve.length < 2) return;
  const cx0 = left + pad;
  const cx1 = tx0 - gap;
  const first = curve[0].moves;
  const span = Math.max(state.moves, curve.at(-1).moves) - first;
  let low = Infinity;
  let high = -Infinity;
  for (const point of curve) {
    low = Math.min(low, point.best, point.current);
    high = Math.max(high, point.best, point.current);
  }
  const x = (moves) => cx0 + (span > 0 ? ((moves - first) / span) * (cx1 - cx0) : 0);
  const y = (value) => ty1 - (high > low ? ((value - low) / (high - low)) * (ty1 - ty0) : 0);
  const line = (key) => {
    const points = curve.map((point) => world(x(point.moves), y(point[key])));
    const end = curve.at(-1);
    points.push(world(x(first + span), y(end[key])));
    return points;
  };
  stage.polyline(line("current"), "muted");
  stage.polyline(line("best"), "accent");
}

export default {
  name: "simulated_annealing",
  pace: { accept: 0.5, reject: 0.25, improve: 1, done: 1 },
  legend: [
    { style: "route", label: "Trenutna ruta" },
    { style: "faint", label: "Najbolja do sada" },
    { style: "muted-dashed", label: "Odbijen potez" },
  ],

  init(ctx) {
    const mean = meanEdge(ctx);
    return {
      ...baseState(ctx),
      current: null, // { order, length }; početna nasumična ruta se ne javlja
      temperature: null,
      tMax: (ctx.params?.t0_factor ?? T0_FACTOR) * mean,
      tMin: (ctx.params?.t_end_factor ?? T_END_FACTOR) * mean,
      moves: 0,
      accepted: 0,
      rejected: null, // [[a, b], [c, d]] odbijenog poteza
      curve: [], // [{ moves, current, best }]
    };
  },

  apply(state, step) {
    track(state, step);
    state.moves = step.moves;
    state.accepted = step.accepted;
    if (Number.isFinite(step.temperature)) {
      state.temperature = step.temperature;
      state.tMax = Math.max(state.tMax, step.temperature);
    }
    state.rejected = null;
    if (step.type === "reject") {
      state.rejected = step.edges;
      return;
    }
    if (step.type === "done") {
      state.current = { order: step.order, length: step.length };
      return;
    }
    state.current = { order: step.order, length: step.length };
    // I prihvaćen potez može biti najbolji do sada, ako je korak improve izostavljen.
    if (step.type === "improve" || !state.best || step.length < state.best.length) {
      if (!state.best || step.length <= state.best.length) {
        state.best = { order: step.order, length: step.length };
      }
    }
    record(state);
  },

  describe(state, step) {
    if (!step) {
      return describeStart(
        "Polazim od nasumične rute i nasumično mijenjam po dvije grane. Dok je temperatura visoka, prihvatam i lošije rute.",
      );
    }
    if (step.type === "accept") {
      const amount = len(state, Math.abs(step.delta));
      if (step.delta <= 0) {
        return {
          title: `Prihvatam potez: ruta ${names(state, step.order)} je kraća za ${amount} i sada je duga ${len(state, step.length)}.`,
          detail: "Potez koji ne produžava rutu prihvata se uvijek (L7, L8).",
        };
      }
      return {
        title: `Prihvatam potez iako je ruta ${names(state, step.order)} duža za ${amount}; sada je duga ${len(state, step.length)}.`,
        detail: `Na temperaturi ${temp(step.temperature)} lošiji potez prolazi sa vjerovatnoćom ${formatPercent(chance(step.delta, step.temperature))} (L7). Tako pretraga može da izađe iz lokalnog minimuma.`,
      };
    }
    if (step.type === "reject") {
      const [first, second] = step.edges;
      return {
        title: `Odbijam zamjenu grana ${edgeName(state, first)} i ${edgeName(state, second)}: ruta bi bila duža za ${len(state, step.delta)}.`,
        detail: `Na temperaturi ${temp(step.temperature)} takav potez prolazi sa vjerovatnoćom ${formatPercent(chance(step.delta, step.temperature))}, i ovog puta nije prošao (L10).`,
      };
    }
    if (step.type === "improve") {
      return {
        title: `Nova najbolja ruta: ${names(state, step.order)}, dužine ${len(state, step.length)}.`,
        detail: "Pamtim je posebno, jer trenutna ruta kasnije može ponovo da se pogorša (L9).",
      };
    }
    const share = state.moves > 0 ? (state.accepted / state.moves) * 100 : 0;
    return describeDone(state, {
      line: "L12",
      tail: `Temperatura je pala ispod krajnje. Od ${formatInt(state.moves)} poteza prihvaćeno je ${formatPercent(share)}. Vraćam najbolju rutu koju sam vidio; drugo sjeme može dati drugu.`,
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0 ? "postoji samo jedna ruta" : "temperatura je pala, vraća najbolju viđenu rutu";
    }
    return "nasumične zamjene grana; lošije rute prolaze dok je temperatura visoka";
  },

  stats(state) {
    const share = state.moves > 0 ? (state.accepted / state.moves) * 100 : 0;
    const current = state.current ? len(state, state.current.length) : "–";
    const best = state.best ? len(state, state.best.length) : "–";
    return [
      {
        label: "TEMPERATURA",
        value: state.temperature === null ? "–" : temp(state.temperature),
        note: state.tMax > 0 ? `početna ${temp(state.tMax)}` : "",
      },
      { label: "TRENUTNA DUŽINA", value: current, note: state.best ? `najbolja ${best}` : "" },
      {
        label: "POTEZI",
        value: formatInt(state.moves),
        note: `prihvaćeno ${formatPercent(share)}`,
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    if (state.done) return `najbolja ${len(state, state.best.length)}`;
    const t = state.temperature === null ? "–" : temp(state.temperature);
    const current = state.current ? len(state, state.current.length) : "–";
    const best = state.best ? len(state, state.best.length) : "–";
    return `T = ${t} · trenutna ${current} · najbolja ${best}`;
  },

  draw(stage, state) {
    if (state.done) {
      stage.route(state.best.order, "route-final");
      drawCities(stage, state);
      if (!state.ctx.compact && state.curve.length > 0) drawInset(stage, state);
      return;
    }
    if (state.best) stage.route(state.best.order, "faint");
    if (state.current) stage.route(state.current.order, "route");
    if (state.rejected) stage.edges(state.rejected, "muted-dashed");
    drawCities(stage, state, { rings: state.rejected ? state.rejected.flat() : [] });
    if (!state.ctx.compact && state.step) drawInset(stage, state);
  },
};
