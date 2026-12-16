// Kolonija mrava: mravi grade rute prateći feromon; kraće rute ostavljaju jači
// trag, pa se tragovi iz iteracije u iteraciju zgušnjavaju u jednu rutu.

import { formatInt } from "../../format.js";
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

const DEFAULT_ITERATIONS = 100; // podrazumijevano u paketu, kad sekcija ne zada

function offDiagonalMax(matrix) {
  let max = 0;
  for (let a = 0; a < matrix.length; a += 1) {
    const row = matrix[a];
    for (let b = 0; b < row.length; b += 1) {
      if (a !== b && row[b] > max) max = row[b];
    }
  }
  return max;
}

const ofTotal = (state) => `${formatInt(state.iteration)} / ${formatInt(state.total)}`;

export default {
  name: "ant_colony",
  pace: { improve: 1, iteration: 1, done: 1 },
  legend: [
    { style: "faint", label: "Tragovi feromona (deblji je jači)" },
    { style: "accent", label: "Najbolja ruta do sada" },
  ],

  // Na kraju tragovi feromona ostaju na platnu ispod nađene rute.
  legendFor(state) {
    if (!state.done || !state.pheromone) return null;
    return [this.legend[0], { style: "route-final", label: "Nađena ruta" }];
  },

  init(ctx) {
    return {
      ...baseState(ctx),
      total: ctx.params?.iterations ?? DEFAULT_ITERATIONS,
      iteration: 0,
      pheromone: null, // matrica n × n posljednje iteracije
      maxPheromone: 0,
      iterOrder: null,
      iterLength: null,
    };
  },

  apply(state, step) {
    track(state, step);
    if (Number.isFinite(step.iteration)) state.iteration = step.iteration;
    if (step.type === "improve") {
      state.best = { order: step.order, length: step.length };
    } else if (step.type === "iteration") {
      state.pheromone = step.pheromone;
      state.maxPheromone = offDiagonalMax(step.pheromone);
      state.iterOrder = step.iter_order;
      state.iterLength = step.iter_length;
      state.best = { order: step.best_order, length: step.best_length };
    } else if (step.type === "done") {
      // Sa samo jednim korakom (do tri grada) nije bilo iteracija.
      if (state.work === 0) state.total = state.iteration;
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart(
        "Mravi grade rute grad po grad: češće biraju bliže gradove i grane sa jačim tragom feromona.",
      );
    }
    if (step.type === "improve") {
      return {
        title: `Jedan mrav je našao kraću rutu: ${names(state, step.order)}, dužine ${len(state, step.length)}.`,
        detail: `To je najbolja ruta do sada (L6), u iteraciji ${ofTotal(state)}.`,
      };
    }
    if (step.type === "iteration") {
      return {
        title: `Završena je iteracija ${ofTotal(state)}. Najkraća ruta mrava u njoj je duga ${len(state, step.iter_length)}, a najbolja do sada ${len(state, step.best_length)}.`,
        detail: "Dio feromona je ispario, a svaki mrav je po svojoj ruti ostavio trag koji je jači što je ruta kraća (L7, L8). Zato se debele linije skupljaju oko kratkih ruta.",
      };
    }
    return describeDone(state, {
      line: "L9",
      tail: `Poslije ${formatInt(state.iteration)} iteracija vraćam najbolju rutu koju je ijedan mrav našao. Drugo sjeme može dati drugu.`,
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0 ? "postoji samo jedna ruta" : "vraća najbolju rutu koju je ijedan mrav našao";
    }
    return "mravi prate tragove feromona; kraće rute ostavljaju jači trag";
  },

  stats(state) {
    return [
      { label: "ITERACIJA", value: ofTotal(state), note: "" },
      {
        label: "NAJBOLJA DUŽINA",
        value: state.best ? len(state, state.best.length) : "–",
        note: "",
      },
      {
        label: "RUTA ITERACIJE",
        value: state.iterLength === null ? "–" : len(state, state.iterLength),
        note: state.iterLength === null ? "" : "najkraća",
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    const best = state.best ? len(state, state.best.length) : "–";
    return `iteracija ${ofTotal(state)} · najbolja ${best}`;
  },

  draw(stage, state) {
    if (state.pheromone) stage.weightedEdges(state.pheromone, state.maxPheromone);
    if (state.done) {
      stage.route(state.best.order, "route-final");
    } else if (state.best) {
      stage.route(state.best.order, state.step?.type === "improve" ? "accent-thick" : "accent");
    }
    drawCities(stage, state);
  },
};
