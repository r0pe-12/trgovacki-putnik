import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LIMITS, exclusionMessage } from "../js/limits.js";
import { paramControls, paramsFor, runPlan } from "../js/sections/lab.js";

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
