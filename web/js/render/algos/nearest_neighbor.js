// Najbliži susjed: put raste grad po grad, uvijek u najbliži neposjećeni.

import { formatInt } from "../../format.js";
import {
  WORK_NOTE,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  label,
  len,
  lerpPoint,
  names,
  pathLength,
  progress,
  track,
} from "./common.js";

const MAX_DISTANCE_NOTES = 8;

function nearest(candidates) {
  let best = null;
  for (const candidate of candidates) {
    if (!best || candidate[1] < best[1]) best = candidate;
  }
  return best;
}

export default {
  name: "nearest_neighbor",
  pace: { consider: 0.5, extend: 1, done: 1 },
  legend: [
    { style: "accent", label: "Put do sada" },
    { style: "faint", label: "Udaljenosti do neposjećenih" },
    { style: "accent-thick", label: "Izabrana grana" },
  ],

  init(ctx) {
    const start = ctx.params?.start ?? 0;
    return {
      ...baseState(ctx),
      path: ctx.n > 0 ? [start] : [],
      current: start,
      candidates: [],
      added: null,
      length: 0,
    };
  },

  apply(state, step) {
    track(state, step);
    if (step.type === "consider") {
      state.current = step.current;
      state.candidates = step.candidates;
      state.added = null;
    } else if (step.type === "extend") {
      state.path = step.path;
      state.added = step.added;
      state.current = step.added;
      state.length = pathLength(step.path, state.ctx.dist);
    } else if (step.type === "done") {
      // Kad stigne samo `done` (do tri grada), put je cijela ruta.
      if (state.path.length < step.order.length) state.path = [...step.order];
      state.candidates = [];
      state.added = null;
    }
  },

  describe(state, step) {
    if (!step) return describeStart("Krećem iz jednog grada i uvijek idem u najbliži neposjećeni.");
    if (step.type === "consider") {
      const best = nearest(step.candidates);
      const count = step.candidates.length;
      return {
        title:
          count === 1
            ? `Stojim u gradu ${label(state, step.current)}. Ostao je još samo grad ${label(state, best[0])}.`
            : `Stojim u gradu ${label(state, step.current)} i mjerim udaljenost do ${formatInt(count)} neposjećenih gradova.`,
        detail: `Najbliži je ${label(state, best[0])}, na udaljenosti ${len(state, best[1])}. Njega biram u liniji L5.`,
      };
    }
    if (step.type === "extend") {
      const left = state.n - step.path.length;
      const next =
        left > 0
          ? `Odatle ponovo tražim najbližeg među preostalih ${formatInt(left)} (L2).`
          : "Svi gradovi su posjećeni, pa se vraćam u polazni grad (L7).";
      return {
        title: `Idem u grad ${label(state, step.added)}, najbliži neposjećeni.`,
        detail: `Put do sada: ${names(state, step.path)}, dužine ${len(state, state.length)}. ${next}`,
      };
    }
    const first = state.path[0];
    const last = state.path.at(-1);
    return describeDone(state, {
      line: "L7",
      tail: `Posljednja grana me vraća iz grada ${label(state, last)} u ${label(state, first)}. Nisam gledao unaprijed, pa ova ruta ne mora biti najkraća.`,
    });
  },

  caption(state) {
    if (state.done) return `ruta dužine ${len(state, state.best.length)}`;
    return `iz grada ${label(state, state.current)} bira najbližeg neposjećenog`;
  },

  stats(state) {
    const length = state.done ? state.best.length : state.length;
    return [
      { label: "POSJEĆENO", value: `${formatInt(state.path.length)} / ${formatInt(state.n)}`, note: "gradova" },
      { label: "TRENUTNI GRAD", value: state.n > 0 ? label(state, state.current) : "–", note: "" },
      {
        label: "DUŽINA PUTA",
        value: len(state, length),
        note: state.done ? "sa povratkom u polazni grad" : "bez povratka",
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    if (state.done) return `ruta ${len(state, state.best.length)}`;
    return `posjećeno ${formatInt(state.path.length)} / ${formatInt(state.n)}`;
  },

  draw(stage, state, fx) {
    const { points, compact } = state.ctx;
    if (state.done) {
      stage.route(state.best.order, "route-final");
      drawCities(stage, state);
      return;
    }
    const type = state.step?.type;
    const path = state.path;
    if (type === "consider") {
      stage.edges(state.candidates.map(([city]) => [state.current, city]), "faint");
      stage.route(path, "accent", { closed: false });
      const best = nearest(state.candidates);
      if (!compact) {
        const shown = [...state.candidates].sort((a, b) => a[1] - b[1]).slice(0, MAX_DISTANCE_NOTES);
        for (const [city, distance] of shown) {
          const [x, y] = lerpPoint(points, state.current, city, 0.5);
          stage.badge(stage.toScreen(x, y), len(state, distance), city === best[0] ? "muted" : "bare");
        }
      }
      drawCities(stage, state, { rings: [state.current], strong: [state.current, best[0]] });
      return;
    }
    if (type === "extend" && path.length >= 2) {
      const from = path.at(-2);
      stage.route(path.slice(0, -1), "accent", { closed: false });
      stage.polyline([points[from], lerpPoint(points, from, state.added, progress(fx))], "accent-thick");
      drawCities(stage, state, { rings: [state.added], strong: [from, state.added] });
      return;
    }
    stage.route(path, "accent", { closed: false });
    drawCities(stage, state, { rings: state.n > 0 ? [state.current] : [] });
  },
};
