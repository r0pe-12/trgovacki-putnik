import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LIMITS, exclusionMessage } from "../js/limits.js";
import { euclid } from "../js/render/algos/common.js";
import { moduleFor } from "../js/render/algos/index.js";
import {
  READ_MS,
  fadeEdges,
  fadesText,
  hintText,
  idleStats,
  legendItems,
  paramControls,
  paramsFor,
  runPlan,
  scrollToShow,
  settingsNote,
} from "../js/sections/lab.js";

const registry = JSON.parse(
  readFileSync(new URL("../data/registry.json", import.meta.url), "utf8"),
);
const defaults = registry.defaults;
const byKey = (controls) => Object.fromEntries(controls.map((c) => [c.key, c]));

test("run_plan_empty_without_cities", () => {
  assert.equal(runPlan("two_opt", 0).kind, "empty");
});

test("run_plan_excluded_above_the_limit", () => {
  const n = LIMITS.brute_force.max + 1;
  const plan = runPlan("brute_force", n, "Gruba sila");
  assert.equal(plan.kind, "excluded");
  assert.deepEqual(plan.message, exclusionMessage("brute_force", "Gruba sila", n));
  assert.equal(runPlan("brute_force", LIMITS.brute_force.max).kind, "run");
});

test("run_plan_detail_follows_limits", () => {
  const full = LIMITS.held_karp.fullUpTo;
  assert.deepEqual(runPlan("held_karp", full), { kind: "run", detail: "full" });
  assert.deepEqual(runPlan("held_karp", full + 1), { kind: "run", detail: "summary" });
  assert.equal(runPlan("two_opt", 3).kind, "run");
  assert.equal(runPlan("two_opt", 1).kind, "run");
});

test("annealing_controls", () => {
  const controls = paramControls("simulated_annealing", 20, defaults);
  assert.deepEqual(controls.map((c) => c.key), ["t0_factor", "cooling", "seed"]);
  const { t0_factor: t0, cooling, seed } = byKey(controls);
  assert.equal(t0.value, 1);
  assert.deepEqual([t0.type, t0.min, t0.max, t0.step], ["range", 0.25, 4, 0.25]);
  assert.equal(cooling.value, 0.98);
  assert.deepEqual([cooling.min, cooling.max, cooling.step], [0.9, 0.995, 0.005]);
  assert.equal(seed.type, "seed");
  assert.equal(seed.value, 0);
});

test("ant_colony_controls", () => {
  const { ants, rho, seed } = byKey(paramControls("ant_colony", 8, defaults));
  assert.equal(ants.value, 8);
  assert.deepEqual([ants.min, ants.max, ants.step], [1, 20, 1]);
  assert.equal(byKey(paramControls("ant_colony", 60, defaults)).ants.value, 20);
  assert.equal(rho.value, 0.3);
  assert.deepEqual([rho.min, rho.max, rho.step], [0.05, 0.9, 0.05]);
  assert.equal(seed.type, "seed");
});

test("two_opt_has_an_initial_route_select", () => {
  const controls = paramControls("two_opt", 5, defaults);
  assert.equal(controls.length, 1);
  assert.equal(controls[0].key, "initial");
  assert.equal(controls[0].type, "select");
  assert.equal(controls[0].options.length, 2);
  assert.equal(controls[0].value, controls[0].options[0].value);
});

test("algorithms_without_parameters_have_no_controls", () => {
  assert.deepEqual(paramControls("held_karp", 5, defaults), []);
  assert.deepEqual(paramControls("brute_force", 5, defaults), []);
});

test("params_for_engine", () => {
  const values = (algo, n) =>
    Object.fromEntries(paramControls(algo, n, defaults).map((c) => [c.key, c.value]));
  assert.deepEqual(paramsFor("held_karp", 5, {}), {});
  assert.deepEqual(paramsFor("two_opt", 4, values("two_opt", 4)), {});
  assert.deepEqual(paramsFor("two_opt", 4, { initial: "given" }), { initial: [0, 1, 2, 3] });
  assert.deepEqual(paramsFor("ant_colony", 8, values("ant_colony", 8)), { ants: 8, rho: 0.3, seed: 0 });
  assert.deepEqual(paramsFor("simulated_annealing", 9, values("simulated_annealing", 9)), {
    t0_factor: 1,
    cooling: 0.98,
    seed: 0,
  });
});

// ── Dorada laboratorije ──────────────────────────────────────────────────────
const circle = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n)]);
function ctxOf(n) {
  const points = circle(n);
  return {
    n, points, labels: points.map((_, i) => String(i)), metric: "euclid", params: {},
    compact: false, initialOrder: null, dist: euclid(points),
  };
}

test("step_text_fades_only_when_the_previous_one_could_be_read", () => {
  // Brzo puštanje: tekst se mijenja bez pretapanja, da ne ostane poluproziran.
  assert.equal(fadesText({ instant: false, shownMs: 75 }), false);
  assert.equal(fadesText({ instant: false, shownMs: 150 }), false);
  assert.equal(fadesText({ instant: false, shownMs: READ_MS - 1 }), false);
  // Korak koji se zadržao (1× ključni korak, ručni korak) se pretapa.
  assert.equal(fadesText({ instant: false, shownMs: READ_MS }), true);
  assert.equal(fadesText({ instant: false, shownMs: 5000 }), true);
  // Iznad 8× prelazi se ne crtaju uopšte.
  assert.equal(fadesText({ instant: true, shownMs: 5000 }), false);
  assert.ok(READ_MS >= 300 && READ_MS <= 600);
});

test("excluded_algorithm_keeps_its_stat_labels", () => {
  for (const { name } of registry.algorithms) {
    const module = moduleFor(name);
    const n = Math.min(24, 200);
    const cells = idleStats(module, ctxOf(n));
    assert.equal(cells.length, 4, name);
    const live = module.stats(module.init(ctxOf(Math.min(n, LIMITS[name].max))));
    cells.forEach((cell, i) => {
      assert.equal(cell.label, live[i].label, name);
      assert.ok(cell.label.length > 0, `${name}: prazan naziv`);
      assert.equal(cell.value, "–", name);
      assert.equal(cell.note, "", name);
    });
  }
  for (const { name } of registry.algorithms) assert.equal(idleStats(moduleFor(name), ctxOf(0)).length, 4, name);
  assert.equal(idleStats(null, ctxOf(5)), null);
});

test("legend_is_empty_when_nothing_is_drawn", () => {
  for (const { name, exact } of registry.algorithms) {
    const module = moduleFor(name);
    assert.deepEqual(legendItems(module, null, exact), [], name);
    const state = module.init(ctxOf(Math.min(8, LIMITS[name].max)));
    const items = legendItems(module, state, exact);
    assert.ok(items.length > 0, name);
    for (const item of items) {
      assert.equal(typeof item.style, "string");
      assert.ok(item.label.length > 0);
    }
  }
});

test("legend_of_a_finished_run_names_only_the_final_route", () => {
  for (const name of ["brute_force", "two_opt", "nearest_neighbor", "branch_and_bound"]) {
    const module = moduleFor(name);
    const info = registry.algorithms.find((a) => a.name === name);
    const state = module.init(ctxOf(6));
    module.apply(state, { type: "done", line: "L1", work: 10, order: [0, 1, 2, 3, 4, 5], length: 6 });
    const items = legendItems(module, state, info.exact);
    assert.deepEqual(items.map((item) => item.style), ["route-final"], name);
    assert.equal(items[0].label, info.exact ? "Najkraća ruta" : "Nađena ruta", name);
  }
});

test("settings_say_once_that_there_are_no_parameters", () => {
  for (const { name } of registry.algorithms) {
    const controls = paramControls(name, 8, defaults);
    const note = settingsNote(name);
    assert.equal(typeof note, "string");
    if (controls.length > 0) continue;
    // Rečenica „X nema parametara.” stoji iznad; napomena je ne ponavlja.
    assert.ok(!/bez podešavanja|nema parametara|nema drugih parametara/.test(note), `${name}: ${note}`);
  }
  assert.equal(settingsNote("branch_and_bound"), "");
  assert.equal(settingsNote("mst_approx"), "");
  // Held-Karp: napomena kaže od koliko gradova stiže uzorak i da se tada prikazuje lista.
  assert.match(settingsNote("held_karp"), /Od 14 gradova/);
  assert.match(settingsNote("held_karp"), /lista/);
});

test("pseudocode_scrolls_only_as_far_as_the_active_line_needs", () => {
  // (vrh linije, visina linije, trenutni skrol, visina okvira) → novi skrol
  assert.equal(scrollToShow(40, 20, 0, 200), 0, "linija je već vidljiva");
  assert.equal(scrollToShow(300, 20, 0, 200), 300 + 20 + 24 - 200, "ispod okvira");
  assert.equal(scrollToShow(10, 20, 120, 200), 0, "iznad okvira, uz vrh");
  assert.equal(scrollToShow(100, 20, 120, 200), 100 - 24, "iznad okvira");
  assert.equal(scrollToShow(190, 40, 0, 200), 190 + 40 + 24 - 200, "napola vidljiva");
  assert.equal(scrollToShow(40, 20, 30, 0), 30, "okvir bez visine");
  // Skrol staje na vrhu linije, da gornja linija ne ostane presječena.
  const tops = [0, 22, 60, 82, 104, 142, 164, 202, 240, 300];
  assert.equal(scrollToShow(300, 20, 0, 200, 24, tops), 164, "prva linija ispod potrebnog skrola");
  assert.equal(scrollToShow(100, 20, 120, 200, 24, tops), 60, "naviše: linija iznad potrebnog skrola");
  assert.equal(scrollToShow(40, 20, 0, 200, 24, tops), 0);
});

test("controls_carry_the_symbol_used_in_the_pseudocode", () => {
  const annealing = byKey(paramControls("simulated_annealing", 20, defaults));
  assert.match(annealing.cooling.label, /α/);
  const ants = byKey(paramControls("ant_colony", 20, defaults));
  assert.match(ants.ants.label, /m\b/);
  assert.match(ants.rho.label, /ρ/);
});

test("pseudocode_frame_fades_the_edge_that_hides_more_lines", () => {
  // (skrol, visina okvira, visina sadržaja) → ivice na kojima se sadržaj nastavlja
  assert.equal(fadeEdges(0, 300, 300), "");
  assert.equal(fadeEdges(0, 250, 333), "bottom");
  assert.equal(fadeEdges(40, 250, 333), "both");
  assert.equal(fadeEdges(83, 250, 333), "top");
  assert.equal(fadeEdges(0.5, 250, 250.4), "", "razlika manja od piksela");
  assert.equal(fadeEdges(0, 0, 333), "");
});

test("hint_names_the_gesture_of_the_device", () => {
  assert.equal(hintText({ count: 5, coarse: false }), "klik dodaje grad · prevlačenje ga pomjera");
  assert.equal(hintText({ count: 5, coarse: true }), "dodir dodaje grad · prevlačenje ga pomjera");
  assert.equal(hintText({ count: 0, coarse: false }), "Dodaj gradove klikom na platno ili izaberi gotov raspored.");
  assert.equal(hintText({ count: 0, coarse: true }), "Dodaj gradove dodirom na platno ili izaberi gotov raspored.");
  assert.equal(hintText({ count: 200, coarse: true }), "Najviše 200 gradova.");
});
