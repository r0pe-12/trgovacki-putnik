// 2-opt: traži par grana čija zamjena skraćuje rutu i obrće dio rute između njih.

import { formatInt, formatPercent, plural } from "../../format.js";
import {
  WORK_NOTE,
  badgePlacer,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  edgeName,
  label,
  len,
  lerpPoint,
  progress,
  routeLength,
  track,
} from "./common.js";

// „Jedna zamjena ju je skratila”, „Dvije zamjene su je skratile”, „5 zamjena ju je skratilo”.
function swapsShortened(swaps) {
  const count = swaps === 1 ? "Jedna" : swaps === 2 ? "Dvije" : formatInt(swaps);
  return plural(
    swaps,
    `${count} zamjena ju je skratila`,
    `${count} zamjene su je skratile`,
    `${count} zamjena ju je skratilo`,
  );
}

function startOrder(ctx) {
  if (Array.isArray(ctx.params?.initial)) return [...ctx.params.initial];
  if (Array.isArray(ctx.initialOrder) && ctx.initialOrder.length === ctx.n) return [...ctx.initialOrder];
  return Array.from({ length: ctx.n }, (_, i) => i);
}

// Željeno mjesto značke Δ: sredina četiri grada čije se grane provjeravaju.
function centre(stage, points, cities) {
  let x = 0;
  let y = 0;
  for (const city of cities) {
    const [px, py] = stage.toScreen(points[city][0], points[city][1]);
    x += px / cities.length;
    y += py / cities.length;
  }
  return [x, y];
}

export default {
  name: "two_opt",
  pace: { consider: 0.25, swap: 1, pass: 0.5, done: 1 },
  legend: [
    { style: "route", label: "Trenutna ruta" },
    { style: "accent-thick", label: "Grane koje se provjeravaju" },
    { style: "accent-dashed", label: "Grane poslije zamjene" },
  ],

  init(ctx) {
    const order = startOrder(ctx);
    const length = routeLength(order, ctx.dist);
    return {
      ...baseState(ctx),
      order,
      length,
      initialLength: length,
      pairs: 0,
      swaps: 0,
      passes: 0,
      edges: null, // [[a, b], [c, d]] posljednjeg koraka consider ili swap
      delta: 0,
    };
  },

  apply(state, step) {
    track(state, step);
    state.pairs = step.pairs;
    state.swaps = step.swaps;
    state.passes = step.passes;
    if (step.type === "consider") {
      state.edges = step.edges;
      state.delta = step.delta;
    } else if (step.type === "swap") {
      state.edges = step.edges;
      state.order = step.order;
      state.length = step.length;
    } else if (step.type === "pass") {
      state.edges = null;
    } else if (step.type === "done") {
      state.edges = null;
      state.order = step.order;
      state.length = step.length;
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart("Polazim od gotove rute i tražim par grana čija zamjena je skraćuje.");
    }
    if (step.type === "consider" || step.type === "swap") {
      const [[a, b], [c, d]] = step.edges;
      const before = `${edgeName(state, [a, b])} i ${edgeName(state, [c, d])}`;
      const after = `${edgeName(state, [a, c])} i ${edgeName(state, [b, d])}`;
      if (step.type === "swap") {
        return {
          title: `Mijenjam grane ${before} granama ${after}.`,
          detail: `Dio rute između gradova ${label(state, b)} i ${label(state, c)} je obrnut i ruta je sada duga ${len(state, step.length)}. Nastavljam od sljedećeg para (L4).`,
        };
      }
      const amount = len(state, Math.abs(step.delta));
      const shorter = step.delta < -1e-9;
      const effect = shorter
        ? `bila kraća za ${amount}`
        : step.delta > 1e-9
          ? `bila duža za ${amount}`
          : "ostala iste dužine";
      return {
        title: `Provjeravam par grana ${before}. Kad bi se zamijenile granama ${after}, ruta bi ${effect}.`,
        detail: shorter
          ? `Zamjena skraćuje rutu, pa se dio rute između gradova ${label(state, b)} i ${label(state, c)} obrće. Slijedi linija L7.`
          : "Zamjena ne skraćuje rutu, pa je preskačem i uzimam sljedeći par (L4).",
      };
    }
    if (step.type === "pass") {
      return step.improved
        ? {
            title: `Završio sam prolaz ${formatInt(step.passes)}. U njemu je bilo zamjena, pa krećem ponovo.`,
            detail: "Poslije zamjene neki drugi par grana može postati isplativ, zato provjeravam sve parove iz početka (L8, pa L2).",
          }
        : {
            title: `Završio sam prolaz ${formatInt(step.passes)} bez ijedne zamjene.`,
            detail: "Nijedan par grana više ne skraćuje rutu, pa stajem (L8).",
          };
    }
    const saved = state.initialLength > 0 ? (1 - state.length / state.initialLength) * 100 : 0;
    return describeDone(state, {
      line: "L9",
      tail:
        state.swaps > 0
          ? `Početna ruta je bila duga ${len(state, state.initialLength)}. ${swapsShortened(state.swaps)} za ${formatPercent(saved)}.`
          : `Početna ruta je već bila takva da je nijedna zamjena dvije grane ne skraćuje.`,
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0
        ? "postoji samo jedna ruta"
        : "nijedna zamjena dvije grane više ne skraćuje rutu";
    }
    return `prolaz ${formatInt(state.passes + 1)} · traži par grana čija zamjena skraćuje rutu`;
  },

  stats(state) {
    const change =
      state.initialLength > 0 ? (state.length / state.initialLength - 1) * 100 : 0;
    return [
      {
        label: "DUŽINA RUTE",
        value: len(state, state.length),
        note: `početna ${len(state, state.initialLength)} · ${formatPercent(change)}`,
      },
      {
        label: "PROVJERENI PAROVI",
        value: formatInt(state.pairs),
        note: `prolaz ${formatInt(state.done ? Math.max(state.passes, 1) : state.passes + 1)}`,
      },
      { label: "ZAMJENE", value: formatInt(state.swaps), note: "" },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    return `${len(state, state.length)} · zamjena ${formatInt(state.swaps)}`;
  },

  draw(stage, state, fx) {
    const { points, compact } = state.ctx;
    if (state.done) {
      stage.route(state.order, "route-final");
      drawCities(stage, state);
      return;
    }
    const type = state.step?.type;
    if (!state.edges || (type !== "consider" && type !== "swap")) {
      stage.route(state.order, "route");
      drawCities(stage, state);
      return;
    }
    const [[a, b], [c, d]] = state.edges;
    const ends = [a, b, c, d];
    if (type === "consider") {
      stage.route(state.order, "route");
      stage.edges([[a, c], [b, d]], "accent-dashed");
      stage.edges([[a, b], [c, d]], "accent-thick");
      drawCities(stage, state, { rings: ends });
      // Značka stoji što bliže paru grana, a da ne prekrije grad ni njegovu oznaku.
      if (!compact) badgePlacer(stage, state)(centre(stage, points, ends), `Δ = ${len(state, state.delta)}`, "accent");
      return;
    }
    // swap: ruta bez dvije nove grane, a one nastaju pomjeranjem krajeva starih.
    const isNew = (x, y) => (x === a && y === c) || (x === c && y === a) || (x === b && y === d) || (x === d && y === b);
    const rest = [];
    for (let i = 0; i < state.order.length; i += 1) {
      const x = state.order[i];
      const y = state.order[(i + 1) % state.order.length];
      if (!isNew(x, y)) rest.push([x, y]);
    }
    stage.edges(rest, "route");
    const t = progress(fx);
    stage.polyline([points[a], lerpPoint(points, b, c, t)], "accent-thick");
    stage.polyline([lerpPoint(points, c, b, t), points[d]], "accent-thick");
    drawCities(stage, state, { rings: ends });
  },
};
