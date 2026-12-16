import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { euclid, labelList } from "../js/render/algos/common.js";
import { MODULES, moduleFor } from "../js/render/algos/index.js";
import { createFakeStage } from "./helpers/fake-stage.js";

const DIR = new URL("./fixtures/steps/", import.meta.url);
const FIXTURES = readdirSync(DIR)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => ({
    name: name.replace(/\.json$/, ""),
    kase: name.split(".")[1],
    ...JSON.parse(readFileSync(new URL(name, DIR), "utf8")),
  }));

// Vrste koraka po ugovoru B.
const STEP_TYPES = {
  brute_force: ["try", "improve"],
  held_karp: ["level", "subset", "reconstruct"],
  branch_and_bound: ["extend", "prune", "improve"],
  mst_approx: ["tree_edge", "visit", "shortcut"],
  nearest_neighbor: ["consider", "extend"],
  cheapest_insertion: ["consider", "insert"],
  two_opt: ["consider", "swap", "pass"],
  simulated_annealing: ["accept", "reject", "improve"],
  ant_colony: ["improve", "iteration"],
};
const DIRTY = ["undefined", "NaN", "null", "[object"];

function makeCtx(fixture, compact = false) {
  return {
    n: fixture.points.length,
    points: fixture.points,
    labels: fixture.labels,
    metric: fixture.metric,
    params: fixture.params,
    compact,
    initialOrder: fixture.initialOrder ?? null,
    dist: euclid(fixture.points),
  };
}

function assertClean(text, where) {
  assert.equal(typeof text, "string", where);
  assert.ok(text.trim().length > 0, `${where}: prazno`);
  for (const bad of DIRTY) assert.ok(!text.includes(bad), `${where}: sadrži ${bad}: ${text}`);
}

// Primjenjuje sve korake; `each(state, step)` se zove poslije svakog.
function play(fixture, { compact = false, each = null } = {}) {
  const module = moduleFor(fixture.algo);
  const state = module.init(makeCtx(fixture, compact));
  for (const step of fixture.steps) {
    module.apply(state, step);
    each?.(state, step);
  }
  return { module, state };
}

const cell = (module, state, label) => {
  const found = module.stats(state).find((c) => c.label === label);
  assert.ok(found, `nema ćelije ${label}`);
  return found;
};

test("module_index_is_consistent", () => {
  for (const [name, module] of Object.entries(MODULES)) {
    assert.equal(module.name, name);
    assert.equal(moduleFor(name), module);
    assert.ok(Array.isArray(module.legend));
  }
  assert.equal(moduleFor("nema_ga"), null);
  const all = [
    "nearest_neighbor", "brute_force", "held_karp", "two_opt",
    "branch_and_bound", "mst_approx", "cheapest_insertion", "simulated_annealing", "ant_colony",
  ];
  assert.equal(Object.keys(MODULES).length, all.length);
  for (const name of all) {
    assert.ok(MODULES[name], `nema modula ${name}`);
  }
});

for (const fixture of FIXTURES) {
  const module = MODULES[fixture.algo];
  const options = { skip: module ? false : "modul još ne postoji" };
  const last = fixture.steps.at(-1);

  test(`${fixture.name}: applies_every_step`, options, () => {
    play(fixture, {
      each: (state, step) => {
        assert.equal(state.work, step.work);
        assert.equal(state.step, step);
      },
    });
  });

  test(`${fixture.name}: final_route_matches_done`, options, () => {
    const { state } = play(fixture);
    assert.equal(last.type, "done");
    assert.equal(state.done, true);
    assert.deepEqual(state.best.order, last.order);
    assert.equal(state.best.length, last.length);
  });

  test(`${fixture.name}: describe_is_clean`, options, () => {
    play(fixture, {
      each: (state, step) => {
        const text = module.describe(state, step);
        assertClean(text.title, `${step.type}.title`);
        assertClean(text.detail, `${step.type}.detail`);
        assertClean(module.caption(state), `${step.type}.caption`);
      },
    });
  });

  test(`${fixture.name}: stats_have_four_cells`, options, () => {
    const check = (state) => {
      const cells = module.stats(state);
      assert.equal(cells.length, 4);
      for (const c of cells) {
        assertClean(c.label, "label");
        assertClean(c.value, `${c.label}.value`);
        if (c.note) assertClean(c.note, `${c.label}.note`);
      }
    };
    check(module.init(makeCtx(fixture)));
    play(fixture, { each: check });
  });

  test(`${fixture.name}: race_line_is_text`, options, () => {
    play(fixture, { each: (state) => assertClean(module.raceLine(state), "raceLine") });
  });

  test(`${fixture.name}: draw_runs_on_fake_stage`, options, () => {
    for (const compact of [false, true]) {
      const stage = createFakeStage({ compact });
      module.draw(stage, module.init(makeCtx(fixture, compact)), { t: 1, instant: false });
      play(fixture, {
        compact,
        each: (state) => {
          for (const fx of [{ t: 0, instant: false }, { t: 0.4, instant: false }, { t: 1, instant: true }]) {
            module.draw(stage, state, fx);
          }
        },
      });
      assert.ok(stage.calls.length > 0);
    }
  });

  if (fixture.kase === "school") {
    test(`${fixture.name}: describe_differs_by_type`, options, () => {
      const titles = new Map(); // vrsta → skup naslova
      play(fixture, {
        each: (state, step) => {
          if (!titles.has(step.type)) titles.set(step.type, new Set());
          titles.get(step.type).add(module.describe(state, step).title);
        },
      });
      const types = [...titles.keys()];
      for (const a of types) {
        for (const b of types) {
          if (a >= b) continue;
          for (const title of titles.get(a)) {
            assert.ok(!titles.get(b).has(title), `${a} i ${b} imaju isti naslov: ${title}`);
          }
        }
      }
      for (const type of [...STEP_TYPES[fixture.algo], "done"]) {
        assert.ok(module.pace[type] > 0, `pace nema ${type}`);
      }
      for (const type of types) assert.ok(module.pace[type] > 0, `pace nema ${type}`);
    });

    test(`${fixture.name}: school_uses_letters`, options, () => {
      let withLetter = 0;
      play(fixture, {
        each: (state, step) => {
          const { title, detail } = module.describe(state, step);
          const text = `${title} ${detail}`;
          assert.ok(!/grad[a-z]* \d/.test(text), `broj umjesto slova: ${text}`);
          if (/\b[A-E]\b/.test(text)) withLetter += 1;
        },
      });
      assert.ok(withLetter > 0);
    });
  }

  if (fixture.kase === "n3") {
    test(`${fixture.name}: trivial_fixture_gives_route_and_text`, options, () => {
      assert.equal(fixture.steps.length, 1);
      const { state } = play(fixture);
      assert.equal(state.best.order.length, 3);
      const text = module.describe(state, last);
      assertClean(text.title, "title");
      assertClean(text.detail, "detail");
      assert.match(`${text.title} ${text.detail}`, /samo jedna ruta/);
    });
  }
}

const school = (algo) => FIXTURES.find((f) => f.name === `${algo}.school`);

test("two_opt_school_numbers", () => {
  const { module, state } = play(school("two_opt"));
  assert.equal(cell(module, state, "ZAMJENE").value, "1");
  const length = cell(module, state, "DUŽINA RUTE");
  assert.equal(length.value, "20,58");
  assert.ok(length.note.includes("25,47"), length.note);
});

test("brute_force_school_numbers", () => {
  const { module, state } = play(school("brute_force"));
  assert.equal(cell(module, state, "PROVJERENE RUTE").value, "12");
});

test("held_karp_school_table", () => {
  const fixture = school("held_karp");
  let checked = 0;
  const { module, state } = play(fixture, {
    each: (state, step) => {
      if (step.type !== "subset") return;
      const entry = state.table.get(step.mask * state.n + step.end);
      assert.ok(entry, "stanje nije u tabeli");
      assert.ok(Math.abs(entry.computed - step.cost) <= 1e-9);
      checked += 1;
    },
  });
  assert.equal(checked, 32);
  assert.equal(state.table.size, 32);
  assert.equal(cell(module, state, "RIJEŠENA STANJA").value, "32 / 32");
  assert.equal(cell(module, state, "DUŽINA RUTE").value, "20,58");
});

test("held_karp_dash_until_done", () => {
  const fixture = school("held_karp");
  const module = moduleFor("held_karp");
  const state = module.init(makeCtx(fixture));
  module.apply(state, fixture.steps[0]);
  assert.equal(cell(module, state, "DUŽINA RUTE").value, "–");
});

test("nearest_neighbor_school_order", () => {
  const fixture = school("nearest_neighbor");
  const { state } = play(fixture);
  assert.equal(labelList(state.path, fixture.labels), "A, B, E, C, D");
});

const fixtureOf = (name) => FIXTURES.find((f) => f.name === name);

test("branch_and_bound_school_numbers", () => {
  const { module, state } = play(school("branch_and_bound"));
  const nodes = cell(module, state, "PROŠIRENI ČVOROVI");
  assert.equal(nodes.value, "28");
  assert.equal(nodes.note, "puna pretraga: 64");
  assert.equal(cell(module, state, "ODSJEČENE GRANE").value, "15");
  assert.ok(Math.abs(state.best.length - 20.58) < 0.005);
  assert.equal(cell(module, state, "NAJBOLJA DO SADA").value, "20,58");
});

test("branch_and_bound_keeps_last_30_pruned", () => {
  const fixture = fixtureOf("branch_and_bound.r12");
  const module = moduleFor("branch_and_bound");
  const state = module.init(makeCtx(fixture));
  const prune = fixture.steps.find((s) => s.type === "prune");
  for (let i = 0; i < 100; i += 1) module.apply(state, prune);
  assert.equal(state.prunedEdges.length, 30);
});

test("mst_approx_tree_then_walk", () => {
  const fixture = school("mst_approx");
  const n = fixture.points.length;
  let sawVisit = false;
  const { module, state } = play(fixture, {
    each: (state, step) => {
      if (step.type === "visit") sawVisit = true;
      if (!sawVisit) assert.equal(state.path.length, 0);
      else assert.equal(state.tree.length, n - 1);
    },
  });
  assert.equal(state.tree.length, n - 1);
  assert.equal(cell(module, state, "GRANE STABLA").value, "4 / 4");
  assert.equal(cell(module, state, "OBIĐENO").value, "5 / 5");
});

test("mst_approx_dash_until_done", () => {
  const fixture = school("mst_approx");
  const module = moduleFor("mst_approx");
  const state = module.init(makeCtx(fixture));
  module.apply(state, fixture.steps[0]);
  assert.equal(cell(module, state, "DUŽINA RUTE").value, "–");
  assert.equal(cell(module, state, "GRANE STABLA").value, "1 / 4");
});

test("cheapest_insertion_school_numbers", () => {
  const { module, state } = play(school("cheapest_insertion"));
  assert.equal(cell(module, state, "UMETNUTO").value, "3 / 3");
  assert.equal(cell(module, state, "DUŽINA RUTE").value, "20,58");
});

test("simulated_annealing_best_never_rises", () => {
  for (const name of ["simulated_annealing.r12", "simulated_annealing.school"]) {
    let previous = Infinity;
    const { state } = play(fixtureOf(name), {
      each: (state) => {
        if (state.best) {
          assert.ok(state.best.length <= previous + 1e-9, "najbolja dužina je porasla");
          previous = state.best.length;
        }
        assert.ok(state.curve.length <= 400);
      },
    });
    assert.ok(state.curve.length > 0);
  }
});

test("simulated_annealing_curve_is_bounded", () => {
  const fixture = fixtureOf("simulated_annealing.r12");
  const module = moduleFor("simulated_annealing");
  const state = module.init(makeCtx(fixture));
  const accept = fixture.steps.find((s) => s.type === "accept");
  for (let i = 1; i <= 5000; i += 1) {
    module.apply(state, { ...accept, moves: i, accepted: i, length: accept.length + (i % 7) });
    assert.ok(state.curve.length <= 400);
  }
  assert.ok(state.curve.length >= 200);
  assert.equal(state.curve.at(-1).moves, 5000);
});

test("ant_colony_matrix_and_iterations", () => {
  const fixture = school("ant_colony");
  const n = fixture.points.length;
  const { module, state } = play(fixture, {
    each: (state, step) => {
      if (step.type !== "iteration") return;
      assert.equal(state.pheromone.length, n);
      for (const row of state.pheromone) assert.equal(row.length, n);
      assert.ok(state.maxPheromone > 0);
    },
  });
  assert.equal(cell(module, state, "ITERACIJA").value, "5 / 5");
  assert.equal(cell(module, state, "NAJBOLJA DUŽINA").value, "20,58");
});

test("label_list_shortens_long_routes", () => {
  const labels = Array.from({ length: 20 }, (_, i) => String(i));
  const text = labelList(labels.map((_, i) => i), labels, 12);
  assert.ok(text.endsWith("…"));
  assert.equal(text.split(", ").length, 13);
});
