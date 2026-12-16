import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { euclid, labelList } from "../js/render/algos/common.js";
import { MODULES, moduleFor } from "../js/render/algos/index.js";
import { badgeSize, obstacles, overlapArea } from "../js/render/labels.js";
import { fitView, makeTransform } from "../js/render/transform.js";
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
  const solved = cell(module, state, "RIJEŠENA STANJA");
  assert.equal(solved.value, "32");
  assert.equal(solved.note, "od 32");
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
  assert.equal(nodes.note, "od 64");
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

// ── Dorada laboratorije ──────────────────────────────────────────────────────
const circle = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n)]);
function circleCtx(n) {
  const points = circle(n);
  return {
    n, points, labels: points.map((_, i) => String(i)), metric: "euclid", params: {},
    compact: false, initialOrder: null, dist: euclid(points),
  };
}
// Na širini 1280 u ćeliju statistike staje 10 znakova punom veličinom slova.
const STAT_CHARS = 10;

test("stat_values_stay_short_enough_for_one_line", () => {
  for (const fixture of FIXTURES) {
    const module = MODULES[fixture.algo];
    play(fixture, {
      each: (state, step) => {
        for (const c of module.stats(state)) {
          assert.ok(c.value.length <= STAT_CHARS, `${fixture.name} ${step.type} ${c.label}: ${c.value}`);
        }
      },
    });
  }
  // Held-Karp sa 19 gradova: 2 359 296 stanja.
  const hk = moduleFor("held_karp");
  const state = hk.init(circleCtx(19));
  hk.apply(state, { type: "subset", line: "L5", work: 21233665, states: 2359296, mask: (1 << 19) - 1, end: 18, cost: 6.25 });
  const solved = hk.stats(state).find((c) => c.label === "RIJEŠENA STANJA");
  assert.equal(solved.value, "2\u00a0359\u00a0296");
  assert.equal(solved.note, "od 2\u00a0359\u00a0296");
  for (const c of hk.stats(state)) assert.ok(c.value.length <= STAT_CHARS, `${c.label}: ${c.value}`);
  // Kaljenje: trenutna i najbolja dužina nisu u istoj vrijednosti.
  const sa = moduleFor("simulated_annealing");
  const annealing = play(fixtureOf("simulated_annealing.r12")).state;
  const current = sa.stats(annealing).find((c) => c.label === "TRENUTNA DUŽINA");
  assert.ok(current, "nema ćelije TRENUTNA DUŽINA");
  assert.ok(!current.value.includes("/"), current.value);
  assert.match(current.note, /^najbolja \d/);
});

test("branch_and_bound_explains_a_search_that_expanded_nothing", () => {
  // Krug: ruta najbližeg susjeda je najkraća, pa se sve grane iz grada 0 odsijeku odmah.
  const module = moduleFor("branch_and_bound");
  const state = module.init(circleCtx(12));
  const order = Array.from({ length: 12 }, (_, i) => i);
  const done = { type: "done", line: "L12", work: 474, nodes: 0, pruned: 11, order, length: state.seed.length };
  module.apply(state, done);
  const text = module.describe(state, done);
  assert.ok(!/Proširio sam 0|\b0 od\b|100,0/.test(text.detail), text.detail);
  assert.match(text.detail, /nijedan čvor/i);
  assert.match(text.detail, /svih 11 grana iz grada 0/);
  assert.match(text.detail, /najbližeg susjeda/);
  assert.match(text.detail, /108\u00a0505\u00a0111/);
  // Staje u četiri reda opisa koraka.
  assert.ok(text.detail.length <= 215, `${text.detail.length}: ${text.detail}`);
  assert.equal(cell(module, state, "PRESKOČENO").value, "100\u00a0%");
  assert.equal(cell(module, state, "PROŠIRENI ČVOROVI").value, "0");
});

test("branch_and_bound_does_not_round_a_partial_search_to_everything", () => {
  const module = moduleFor("branch_and_bound");
  const state = module.init(circleCtx(12));
  const order = Array.from({ length: 12 }, (_, i) => i);
  const done = { type: "done", line: "L12", work: 5000, nodes: 137, pruned: 420, order, length: 6 };
  module.apply(state, done);
  const text = module.describe(state, done);
  assert.ok(!text.detail.includes("100,0"), text.detail);
  assert.match(text.detail, /proširio sam 137/);
  assert.match(text.detail, /više od 99,9\u00a0%/);
  assert.equal(cell(module, state, "PRESKOČENO").value, "> 99,9\u00a0%");
  // Kad udio nije na ivici, ispis je običan.
  const school = play(fixtureOf("branch_and_bound.school"));
  assert.equal(cell(school.module, school.state, "PRESKOČENO").value, "56,3\u00a0%");
  assert.match(school.module.describe(school.state, school.state.step).detail, /preskočilo 56,3\u00a0%/);
});

test("stat_labels_fit_one_line", () => {
  // 138 px na širini 1280: 17 znakova natpisa od 11 px sa razmakom 1,2 px.
  for (const fixture of FIXTURES) {
    const module = MODULES[fixture.algo];
    const { state } = play(fixture);
    for (const c of module.stats(state)) assert.ok(c.label.length <= 17, `${fixture.algo}: ${c.label}`);
  }
});

test("badges_of_two_opt_and_branch_and_bound_do_not_cover_cities", () => {
  const [width, height] = [848, 540];
  for (const name of ["two_opt.r12", "branch_and_bound.r12", "two_opt.school", "branch_and_bound.school"]) {
    const fixture = fixtureOf(name);
    const module = MODULES[fixture.algo];
    const { toScreen, toWorld } = makeTransform(fitView(fixture.points, width / height, 0.18), width, height, 28);
    const screens = fixture.points.map(([x, y]) => toScreen(x, y));
    const big = name.endsWith("school");
    const avoid = obstacles(screens, fixture.labels, { big });
    let badges = 0;
    let covered = 0;
    play(fixture, {
      each: (state) => {
        const stage = createFakeStage({ width, height });
        stage.toScreen = toScreen;
        stage.toWorld = toWorld;
        stage.bigLabels = big;
        module.draw(stage, state, { t: 1, instant: true });
        for (const [kind, anchor, text] of stage.calls) {
          if (kind !== "badge") continue;
          assert.ok(Array.isArray(anchor), `${name}: značka bez izračunatog mjesta`);
          badges += 1;
          const [w, h] = badgeSize(text);
          const rect = [anchor[0] - w / 2, anchor[1] - h / 2, anchor[0] + w / 2, anchor[1] + h / 2];
          if (avoid.some((other) => overlapArea(rect, other) > 0)) covered += 1;
        }
      },
    });
    assert.ok(badges > 0, name);
    assert.equal(covered, 0, `${name}: ${covered} od ${badges} znački prekriva grad ili oznaku`);
  }
});

test("stat_notes_stay_short", () => {
  // Napomena od 24 znaka staje u jedan red na 1440 px i u najviše dva na 1280 px.
  for (const fixture of FIXTURES) {
    const module = MODULES[fixture.algo];
    play(fixture, {
      each: (state, step) => {
        for (const c of module.stats(state)) {
          assert.ok(c.note.length <= 24, `${fixture.name} ${step.type} ${c.label}: ${c.note}`);
        }
      },
    });
  }
});

test("two_opt_names_the_number_of_swaps_in_words_that_agree", () => {
  const module = moduleFor("two_opt");
  const fixture = fixtureOf("two_opt.school");
  const last = fixture.steps.at(-1);
  const tail = (swaps) => {
    const state = module.init(makeCtx(fixture));
    const step = { ...last, swaps };
    module.apply(state, step);
    return module.describe(state, step).detail;
  };
  assert.match(tail(1), /Jedna zamjena ju je skratila za 19,2\u00a0%/);
  assert.match(tail(2), /Dvije zamjene su je skratile za/);
  assert.match(tail(3), /3 zamjene su je skratile za/);
  assert.match(tail(5), /5 zamjena ju je skratilo za/);
  assert.match(tail(12), /12 zamjena ju je skratilo za/);
  assert.match(tail(21), /21 zamjena ju je skratila za/);
  assert.match(tail(22), /22 zamjene su je skratile za/);
  for (const swaps of [1, 2, 3, 5, 21]) assert.ok(!/[()]/.test(tail(swaps).replace(/\(L\d+\)/g, "")), tail(swaps));
});

test("annealing_inset_moves_to_a_corner_without_cities", () => {
  const module = moduleFor("simulated_annealing");
  // Lažno platno: ekran = svijet × 100, veličina 848 × 540; umetak je 220 × 80.
  const insetCorner = (points) => {
    const ctx = {
      n: points.length, points, labels: points.map((_, i) => String(i)), metric: "euclid", params: {},
      compact: false, initialOrder: null, dist: euclid(points),
    };
    const state = module.init(ctx);
    const order = points.map((_, i) => i);
    for (let i = 1; i <= 3; i += 1) {
      module.apply(state, { type: "accept", line: "L8", work: i, moves: i, accepted: i, temperature: 1, delta: -0.1, order, length: 10 - i });
    }
    const stage = createFakeStage();
    module.draw(stage, state, { t: 1, instant: true });
    const box = stage.calls.find(([name, , options]) => name === "polygon" && options?.fill === "--bg");
    return box[1][0].map((v) => Math.round(v * 100));
  };
  // Bez gradova u donjem desnom uglu umetak ostaje tamo.
  assert.deepEqual(insetCorner([[1, 1], [2, 2], [3, 1], [1, 3]]), [612, 444]);
  // Gradovi ispod umetka: seli se u gornji desni ugao, ispod natpisa platna.
  assert.deepEqual(insetCorner([[7, 5], [8, 4.8], [1, 1], [2, 2]]), [612, 48]);
  // Zauzeta oba desna ugla: gornji lijevi.
  assert.deepEqual(insetCorner([[7, 5], [8, 4.8], [7, 1], [2, 2]]), [16, 48]);
});

test("ant_colony_legend_keeps_the_trails_next_to_the_final_route", () => {
  const { module, state } = play(school("ant_colony"));
  assert.deepEqual(module.legendFor(state).map((item) => item.style), ["faint", "route-final"]);
  assert.equal(module.legendFor(module.init(makeCtx(school("ant_colony")))), null);
});

test("label_list_shortens_long_routes", () => {
  const labels = Array.from({ length: 20 }, (_, i) => String(i));
  const text = labelList(labels.map((_, i) => i), labels, 12);
  assert.ok(text.endsWith("…"));
  assert.equal(text.split(", ").length, 13);
});
