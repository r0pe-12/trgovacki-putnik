// Aproksimacija preko minimalnog razapinjućeg stabla: prvo raste stablo (Prim),
// zatim se obilazi u preorderu, a već posjećeni gradovi se preskaču prečicom.

import { formatInt } from "../../format.js";
import {
  WORK_NOTE,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  edgeName,
  joinAnd,
  label,
  len,
  lerpPoint,
  pathLength,
  progress,
  track,
} from "./common.js";

const skippedNames = (state, cities) => joinAnd(cities.map((city) => label(state, city)));

export default {
  name: "mst_approx",
  pace: { tree_edge: 1, visit: 1, shortcut: 1, done: 1 },
  legend: [
    { style: "accent", label: "Grane stabla" },
    { style: "accent-thick", label: "Put obilaska" },
    { style: "accent-dashed", label: "Prečica" },
  ],

  init(ctx) {
    return {
      ...baseState(ctx),
      tree: [], // [[roditelj, dijete], …]
      treeCount: 0,
      path: [],
      visited: 0,
      shortcut: null, // { skipped, from, to } posljednjeg koraka shortcut
    };
  },

  apply(state, step) {
    track(state, step);
    if (step.type === "tree_edge") {
      state.tree.push(step.edge);
      state.treeCount = state.tree.length;
    } else if (step.type === "visit") {
      state.path = step.path;
      state.visited = step.path.length;
      // Obilazak počinje tek kad je stablo gotovo.
      state.treeCount = Math.max(state.n - 1, 0);
      if (state.shortcut && state.shortcut.to !== step.city) state.shortcut = null;
    } else if (step.type === "shortcut") {
      state.shortcut = { skipped: step.skipped, from: step.from, to: step.to };
      state.treeCount = Math.max(state.n - 1, 0);
    } else if (step.type === "done") {
      state.path = step.order;
      state.visited = state.n;
      state.treeCount = Math.max(state.n - 1, 0);
      state.shortcut = null;
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart(
        `Prvo gradim najkraće stablo koje povezuje sve gradove, počevši od grada ${label(state, 0)}.`,
      );
    }
    if (step.type === "tree_edge") {
      const [parent, child] = step.edge;
      return {
        title: `Dodajem u stablo granu ${edgeName(state, step.edge)}, dugu ${len(state, state.ctx.dist(parent, child))}.`,
        detail: `Grad ${label(state, child)} je od svih gradova van stabla najbliži stablu (L3, L4). Stablo sada ima ${formatInt(state.treeCount)} od ${formatInt(state.n - 1)} grana.`,
      };
    }
    if (step.type === "visit") {
      return {
        title:
          step.path.length <= 1
            ? `Stablo je gotovo. Obilazak počinjem iz grada ${label(state, step.city)}.`
            : `Obilazim stablo i dolazim u grad ${label(state, step.city)}.`,
        detail: `Gradove dodajem na rutu redom kojim ih prvi put srećem u stablu (L7). Obiđeno: ${formatInt(step.path.length)} od ${formatInt(state.n)}.`,
      };
    }
    if (step.type === "shortcut") {
      const many = step.skipped.length > 1;
      const back = step.line === "L9";
      return {
        title: `Prečica ${edgeName(state, [step.from, step.to])}: preskačem ${many ? "gradove" : "grad"} ${skippedNames(state, step.skipped)}.`,
        detail: back
          ? `Na povratku na početak stablo bi me vodilo kroz već posjećene gradove, pa idem pravo (L9). Prava linija nije duža od puta kroz stablo.`
          : `Stablo bi me vratilo kroz već posjećene gradove, pa idem pravo u sljedeći neposjećeni (L8). Prava linija nije duža od puta kroz stablo.`,
      };
    }
    return describeDone(state, {
      line: "L10",
      tail: "Ruta je najviše dva puta duža od najkraće, jer je stablo kraće od svake rute, a obilazak ga prelazi najviše dva puta.",
    });
  },

  caption(state) {
    if (state.done) {
      return state.work === 0 ? "postoji samo jedna ruta" : "ruta je najviše dva puta duža od najkraće";
    }
    return state.visited > 0 || state.shortcut
      ? "obilazi stablo i preskače već posjećene gradove"
      : "gradi najkraće stablo koje povezuje sve gradove";
  },

  stats(state) {
    return [
      {
        label: "GRANE STABLA",
        value: `${formatInt(state.treeCount)} / ${formatInt(Math.max(state.n - 1, 0))}`,
        note: "",
      },
      { label: "OBIĐENO", value: `${formatInt(state.visited)} / ${formatInt(state.n)}`, note: "" },
      {
        label: "DUŽINA RUTE",
        value: state.done ? len(state, state.best.length) : "–",
        note:
          !state.done && state.path.length > 1
            ? `put do sada ${len(state, pathLength(state.path, state.ctx.dist))}`
            : "",
      },
      { label: "RAD", value: formatInt(state.work), note: WORK_NOTE },
    ];
  },

  raceLine(state) {
    if (state.done) return `dužina ${len(state, state.best.length)}`;
    if (state.visited > 0 || state.shortcut) {
      return `obilazak ${formatInt(state.visited)} / ${formatInt(state.n)}`;
    }
    return `stablo ${formatInt(state.treeCount)} / ${formatInt(Math.max(state.n - 1, 0))}`;
  },

  draw(stage, state, fx) {
    const { points } = state.ctx;
    if (state.done) {
      stage.edges(state.tree, "faint");
      stage.route(state.best.order, "route-final");
      drawCities(stage, state);
      return;
    }
    const type = state.step?.type;
    const t = progress(fx);
    if (type === "tree_edge" || !type) {
      const last = state.tree.at(-1);
      stage.edges(state.tree.slice(0, -1), "accent");
      if (last) {
        stage.polyline([points[last[0]], lerpPoint(points, last[0], last[1], t)], "accent");
        drawCities(stage, state, { rings: [last[1]] });
      } else drawCities(stage, state);
      return;
    }
    stage.edges(state.tree, "faint");
    const path = state.path;
    if (type === "visit" && path.length >= 2) {
      const [a, b] = path.slice(-2);
      stage.route(path.slice(0, -1), "accent-thick", { closed: false });
      stage.polyline([points[a], lerpPoint(points, a, b, t)], "accent-thick");
      drawCities(stage, state, { rings: [b] });
      return;
    }
    stage.route(path, "accent-thick", { closed: false });
    if (type === "shortcut" && state.shortcut) {
      const { from, to, skipped } = state.shortcut;
      stage.polyline([points[from], lerpPoint(points, from, to, t)], "accent-dashed");
      drawCities(stage, state, { rings: skipped, strong: [from, to, ...skipped] });
      return;
    }
    drawCities(stage, state, { rings: path.slice(-1) });
  },
};
