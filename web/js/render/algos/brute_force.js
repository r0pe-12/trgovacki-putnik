// Gruba sila: redom provjerava svaku rutu i pamti najkraću.

import { formatInt, routeCount } from "../../format.js";
import {
  WORK_NOTE,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  len,
  names,
  track,
} from "./common.js";

export default {
  name: "brute_force",
  pace: { try: 0.5, improve: 1, done: 1 },
  legend: [
    { style: "route", label: "Ruta koja se provjerava" },
    { style: "route-final", label: "Najbolja do sada" },
  ],

  init(ctx) {
    return {
      ...baseState(ctx),
      routes: 0,
      total: routeCount(ctx.n),
      current: null, // { order, length }: ruta koja se provjerava
      found: null, // najbolja do sada
      previousLength: null, // dužina najbolje prije posljednjeg poboljšanja
    };
  },

  apply(state, step) {
    track(state, step);
    state.routes = step.routes;
    if (step.type === "try") {
      state.current = { order: step.order, length: step.length };
    } else if (step.type === "improve") {
      state.previousLength = state.found ? state.found.length : null;
      state.found = { order: step.order, length: step.length };
      state.current = state.found;
      state.best = state.found;
    } else if (step.type === "done") {
      state.found = state.best;
      state.current = null;
    }
  },

  describe(state, step) {
    if (!step) return describeStart("Provjeravam svaku rutu redom i pamtim najkraću.");
    if (step.type === "try") {
      const title = `Provjeravam rutu ${names(state, step.order)}: duga je ${len(state, step.length)}.`;
      if (!state.found) {
        return { title, detail: "Ovo je prva ruta, pa je za sada najbolja. Pamtim je u liniji L6." };
      }
      const shorter = step.length < state.found.length - 1e-9;
      return {
        title,
        detail: shorter
          ? `Kraća je od najbolje do sada (${len(state, state.found.length)}), pa je pamtim u liniji L6.`
          : `Najbolja do sada je ${len(state, state.found.length)}, pa ovu odbacujem i uzimam sljedeću permutaciju (L2).`,
      };
    }
    if (step.type === "improve") {
      const gain =
        state.previousLength === null
          ? "Do sada nisam imao nijednu rutu."
          : `Kraća je od prethodne najbolje za ${len(state, state.previousLength - step.length)}.`;
      return {
        title: `Pamtim rutu ${names(state, step.order)} kao najbolju do sada: ${len(state, step.length)}.`,
        detail: `${gain} Nastavljam sa sljedećom permutacijom (L2).`,
      };
    }
    return describeDone(state, {
      exact: true,
      line: "L7",
      tail: `Provjerio sam svih ${formatInt(state.total)} ruta, pa kraća ne postoji.`,
    });
  },

  caption(state) {
    if (state.done && state.work === 0) return "postoji samo jedna ruta";
    return `ruta ${formatInt(state.routes)} od ${formatInt(state.total)}`;
  },

  stats(state) {
    return [
      { label: "PROVJERENE RUTE", value: formatInt(state.routes), note: `od ${formatInt(state.total)}` },
      {
        label: "NAJBOLJA DUŽINA",
        value: state.found ? len(state, state.found.length) : "–",
        note: state.done ? "najkraća ruta" : "do sada",
      },
      {
        label: "OVA RUTA",
        value: state.current ? len(state, state.current.length) : "–",
        note: state.current && state.current === state.found ? "nova najbolja" : "",
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    return `ruta ${formatInt(state.routes)} od ${formatInt(state.total)}`;
  },

  draw(stage, state) {
    if (state.current && state.current !== state.found) stage.route(state.current.order, "route");
    if (state.found) stage.route(state.found.order, "route-final");
    drawCities(stage, state);
  },
};
