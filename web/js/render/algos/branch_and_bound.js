// Grananje i ograničavanje: pretraga u dubinu koja odsijeca grane čija donja
// granica nije manja od najbolje poznate rute.

import { formatInt, formatPercent } from "../../format.js";
import {
  baseState,
  describeDone,
  describeStart,
  drawCities,
  edgeName,
  label,
  len,
  lerpPoint,
  names,
  progress,
  routeLength,
  track,
} from "./common.js";

const MAX_PRUNED = 30; // koliko se posljednjih odsječenih grana crta
const FRESH_PRUNED = 10; // toliko najnovijih je isprekidano, starije su blijede

// Broj čvorova pune pretrage: Σₖ (n − 1)! / (n − 1 − k)! za k = 1 … n − 1.
function fullSearch(n) {
  let total = 0n;
  let term = 1n;
  for (let k = 1; k < n; k += 1) {
    term *= BigInt(n - k);
    total += term;
  }
  return total;
}

// Ruta najbližeg susjeda iz grada 0: početna „najbolja” (L1), koju koraci ne javljaju.
function nearestNeighbor(ctx) {
  if (ctx.n === 0) return [];
  const order = [0];
  const used = new Set(order);
  while (order.length < ctx.n) {
    const last = order.at(-1);
    let next = -1;
    let nearest = Infinity;
    for (let city = 0; city < ctx.n; city += 1) {
      if (used.has(city)) continue;
      const d = ctx.dist(last, city);
      if (d < nearest) {
        nearest = d;
        next = city;
      }
    }
    order.push(next);
    used.add(next);
  }
  return order;
}

const incumbent = (state) => state.best ?? state.seed;

export default {
  name: "branch_and_bound",
  pace: { extend: 0.5, prune: 0.5, improve: 1, done: 1 },
  legend: [
    { style: "accent", label: "Djelimična ruta" },
    { style: "muted-dashed", label: "Odsječene grane" },
    { style: "route", label: "Najbolja do sada" },
  ],

  init(ctx) {
    const order = nearestNeighbor(ctx);
    return {
      ...baseState(ctx),
      seed: { order, length: routeLength(order, ctx.dist) },
      full: fullSearch(ctx.n),
      nodes: 0,
      pruned: 0,
      path: ctx.n > 0 ? [0] : [],
      prunedEdges: [], // posljednjih MAX_PRUNED, najnovija na kraju
      bound: null,
    };
  },

  apply(state, step) {
    track(state, step);
    state.nodes = step.nodes;
    state.pruned = step.pruned;
    if (step.type === "extend") {
      state.path = step.path;
      state.bound = step.bound;
    } else if (step.type === "prune") {
      state.path = step.path.slice(0, -1);
      state.bound = step.bound;
      state.prunedEdges.push(step.path.slice(-2));
      if (state.prunedEdges.length > MAX_PRUNED) state.prunedEdges.shift();
      // Dužina najbolje stiže uz korak; ruta se zna tek poslije prvog poboljšanja.
      if (!state.best) state.seed = { ...state.seed, length: step.best_length };
    } else if (step.type === "improve") {
      state.best = { order: step.order, length: step.length };
      state.path = step.order;
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart(
        `Polazim od rute najbližeg susjeda kao najbolje do sada i gradim rute grad po grad iz grada ${label(state, 0)}.`,
      );
    }
    if (step.type === "extend") {
      const added = step.path.at(-1);
      return {
        title: `Produžavam put do grada ${label(state, added)}: ${names(state, step.path)}. Donja granica je ${len(state, step.bound)}.`,
        detail: `Put do sada je dug ${len(state, step.cost)}. Granica je manja od najbolje rute (${len(state, incumbent(state).length)}), pa ovim putem još može da se nađe kraća (L10).`,
      };
    }
    if (step.type === "prune") {
      const edge = step.path.slice(-2);
      return {
        title: `Odsijecam granu ${edgeName(state, edge)}: granica ${len(state, step.bound)} nije manja od najbolje rute ${len(state, step.best_length)}.`,
        detail: `Nijedna ruta koja počinje sa ${names(state, step.path)} ne može biti kraća od najbolje do sada, pa ih sve preskačem odjednom (L9).`,
      };
    }
    if (step.type === "improve") {
      return {
        title: `Našao sam kraću rutu: ${names(state, step.order)}, dužine ${len(state, step.length)}.`,
        detail: "Ona je sada najbolja do sada, pa će se od ovog trenutka odsijecati više grana (L5).",
      };
    }
    const skipped = state.full > 0n ? (1 - state.nodes / Number(state.full)) * 100 : 0;
    return describeDone(state, {
      exact: true,
      line: "L12",
      tail: `Proširio sam ${formatInt(state.nodes)} od ${formatInt(state.full)} čvorova pune pretrage; odsijecanje je preskočilo ${formatPercent(Math.max(skipped, 0))}.`,
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0 ? "postoji samo jedna ruta" : "sve grane su obrađene, ruta je najkraća";
    }
    return "gradi rutu grad po grad i odsijeca grane koje ne mogu biti kraće od najbolje";
  },

  stats(state) {
    const full = Number(state.full);
    const skipped = full > 0 && state.step ? Math.max((1 - state.nodes / full) * 100, 0) : 0;
    const best = incumbent(state);
    return [
      {
        label: "PROŠIRENI ČVOROVI",
        value: formatInt(state.nodes),
        note: `puna pretraga: ${formatInt(state.full)}`,
      },
      { label: "ODSJEČENE GRANE", value: formatInt(state.pruned), note: "" },
      {
        label: "PRESKOČENO",
        value: state.step ? formatPercent(skipped) : "–",
        note: "u odnosu na grubu silu",
      },
      {
        label: "NAJBOLJA DO SADA",
        value: len(state, best.length),
        note: state.best ? "" : "ruta najbližeg susjeda",
      },
    ];
  },

  raceLine(state) {
    return `odsječeno ${formatInt(state.pruned)} · najbolja do sada ${len(state, incumbent(state).length)}`;
  },

  draw(stage, state, fx) {
    const { points, compact } = state.ctx;
    if (state.done) {
      stage.route(state.best.order, "route-final");
      drawCities(stage, state);
      return;
    }
    const type = state.step?.type;
    stage.route(incumbent(state).order, "route");
    if (type === "improve") {
      stage.route(state.best.order, "accent-thick");
      drawCities(stage, state);
      return;
    }
    const old = Math.max(state.prunedEdges.length - FRESH_PRUNED, 0);
    stage.edges(state.prunedEdges.slice(0, old), "faint");
    stage.edges(state.prunedEdges.slice(old), "muted-dashed");
    const path = state.path;
    if (type === "extend" && path.length >= 2) {
      const [a, b] = path.slice(-2);
      stage.route(path.slice(0, -1), "accent", { closed: false });
      stage.polyline([points[a], lerpPoint(points, a, b, progress(fx))], "accent-thick");
      drawCities(stage, state, { rings: [b] });
      return;
    }
    stage.route(path, "accent", { closed: false });
    if (type === "prune") {
      const cut = state.prunedEdges.at(-1)[1];
      if (!compact) {
        stage.badge(
          cut,
          `granica ${len(state, state.step.bound)} ≥ ${len(state, state.step.best_length)}`,
          "accent",
        );
      }
      drawCities(stage, state, { rings: [cut] });
      return;
    }
    drawCities(stage, state);
  },
};
