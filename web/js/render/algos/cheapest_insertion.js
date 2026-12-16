// Najjeftinije umetanje: ruta raste od dva grada; svaki put se umeće grad koji
// je najmanje produžava, između dva susjedna grada rute.

import { formatInt } from "../../format.js";
import {
  WORK_NOTE,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  edgeName,
  label,
  len,
  progress,
  routeLength,
  track,
} from "./common.js";

const increaseOf = (ctx, city, [a, b]) => ctx.dist(a, city) + ctx.dist(city, b) - ctx.dist(a, b);

export default {
  name: "cheapest_insertion",
  pace: { consider: 0.5, insert: 1, done: 1 },
  legend: [
    { style: "route", label: "Ruta do sada" },
    { style: "accent-dashed", label: "Mjesto umetanja koje se razmatra" },
    { style: "accent-thick", label: "Umetnuti grad" },
  ],

  init(ctx) {
    return {
      ...baseState(ctx),
      tour: [],
      length: 0,
      inserted: 0,
      city: null, // grad posljednjeg koraka consider ili insert
      between: null,
      increase: null, // povećanje koje se razmatra
      lastIncrease: null, // povećanje posljednjeg umetanja
    };
  },

  apply(state, step) {
    track(state, step);
    if (Number.isFinite(step.inserted)) state.inserted = step.inserted;
    if (step.type === "consider") {
      state.tour = step.tour;
      state.length = routeLength(step.tour, state.ctx.dist);
      state.city = step.city;
      state.between = step.between;
      state.increase = step.increase;
    } else if (step.type === "insert") {
      state.tour = step.tour;
      state.length = step.length;
      state.city = step.city;
      state.between = step.between;
      state.lastIncrease = increaseOf(state.ctx, step.city, step.between);
      state.increase = null;
    } else if (step.type === "done") {
      state.tour = step.order;
      state.length = step.length;
      state.city = null;
      state.between = null;
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart(
        `Polazim od rute kroz grad ${label(state, 0)} i njemu najbliži grad, pa umećem ostale jedan po jedan.`,
      );
    }
    if (step.type === "consider") {
      return {
        title: `Razmatram grad ${label(state, step.city)}: najjeftinije se umeće između gradova ${label(state, step.between[0])} i ${label(state, step.between[1])}, i rutu produžava za ${len(state, step.increase)}.`,
        detail: `Umjesto grane ${edgeName(state, step.between)} išlo bi se preko grada ${label(state, step.city)} (L4). Na kraju biram grad sa najmanjim povećanjem.`,
      };
    }
    if (step.type === "insert") {
      const [a, b] = step.between;
      return {
        title: `Umećem grad ${label(state, step.city)} između gradova ${label(state, a)} i ${label(state, b)}. Ruta je sada duga ${len(state, step.length)}.`,
        detail: `Od svih gradova van rute on je produžava najmanje, za ${len(state, state.lastIncrease)} (L5, L6). Umetnuto: ${formatInt(step.inserted)} od ${formatInt(state.n - 2)}.`,
      };
    }
    return describeDone(state, {
      line: "L9",
      tail: "Svi gradovi su umetnuti. Svako umetanje je bilo najjeftinije u tom trenutku, što ne mora dati najkraću rutu.",
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0 ? "postoji samo jedna ruta" : "svi gradovi su umetnuti u rutu";
    }
    return "umeće grad koji rutu produžava najmanje";
  },

  stats(state) {
    return [
      {
        label: "UMETNUTO",
        value: `${formatInt(state.inserted)} / ${formatInt(Math.max(state.n - 2, 0))}`,
        note: "",
      },
      {
        label: "DUŽINA RUTE",
        value: state.tour.length > 0 || state.done ? len(state, state.length) : "–",
        note: "",
      },
      {
        label: "POVEĆANJE",
        value: state.lastIncrease === null ? "–" : len(state, state.lastIncrease),
        note: state.lastIncrease === null ? "" : "posljednjim umetanjem",
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    return `umetnuto ${formatInt(state.inserted)} / ${formatInt(Math.max(state.n - 2, 0))} · dužina ${len(state, state.length)}`;
  },

  draw(stage, state, fx) {
    const { points } = state.ctx;
    if (state.done) {
      stage.route(state.tour, "route-final");
      drawCities(stage, state);
      return;
    }
    const type = state.step?.type;
    const outside = new Set();
    if (state.tour.length > 0) {
      const inTour = new Set(state.tour);
      for (let city = 0; city < state.n; city += 1) if (!inTour.has(city)) outside.add(city);
    }
    if (type === "consider") {
      const [a, b] = state.between;
      stage.route(state.tour, "route");
      stage.edges([[a, state.city], [state.city, b]], "accent-dashed");
      drawCities(stage, state, { rings: [state.city], dim: outside, strong: [state.city, a, b] });
      return;
    }
    if (type === "insert") {
      const [a, b] = state.between;
      const v = state.city;
      const isNew = (x, y) => (x === v && (y === a || y === b)) || (y === v && (x === a || x === b));
      const rest = [];
      for (let i = 0; i < state.tour.length; i += 1) {
        const x = state.tour[i];
        const y = state.tour[(i + 1) % state.tour.length];
        if (!isNew(x, y)) rest.push([x, y]);
      }
      stage.edges(rest, "route");
      // Grana (a, b) se savija preko grada v: sredina putuje do njega.
      const t = progress(fx);
      const mx = (points[a][0] + points[b][0]) / 2;
      const my = (points[a][1] + points[b][1]) / 2;
      const knee = [mx + (points[v][0] - mx) * t, my + (points[v][1] - my) * t];
      stage.polyline([points[a], knee, points[b]], "accent-thick");
      drawCities(stage, state, { rings: [v], dim: outside, strong: [v, a, b] });
      return;
    }
    stage.route(state.tour, "route");
    drawCities(stage, state, { dim: outside });
  },
};
