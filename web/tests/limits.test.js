import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canRun, detailFor, estimateSeconds, exclusionMessage, heldKarpSampledFrom, LIMITS, MAX_CITIES, STEP_BUDGET,
} from "../js/limits.js";

const NBSP = " ";
const TABLE = {
  brute_force: [11, 7],
  branch_and_bound: [14, 9],
  held_karp: [19, 7],
  ant_colony: [60, 60],
  simulated_annealing: [200, 7],
  two_opt: [200, 30],
  cheapest_insertion: [200, 30],
  nearest_neighbor: [200, 200],
  mst_approx: [200, 200],
};

test("limits table", () => {
  assert.equal(MAX_CITIES, 200);
  assert.deepEqual(Object.keys(LIMITS).sort(), Object.keys(TABLE).sort());
  for (const [algo, [max, fullUpTo]] of Object.entries(TABLE)) {
    assert.equal(LIMITS[algo].max, max, algo);
    assert.equal(LIMITS[algo].fullUpTo, fullUpTo, algo);
    assert.ok(LIMITS[algo].fullUpTo <= LIMITS[algo].max, algo);
    assert.ok(LIMITS[algo].max <= MAX_CITIES, algo);
    assert.equal(LIMITS[algo].ref.n, max, algo);
  }
});

// Pravilo zaključavanja (benchmarks/browser/README.md): izmjereno vrijeme na
// granici, pomnoženo sa 3 za sporije računare, ostaje ispod 10 sekundi.
test("measured reference times keep a threefold reserve", () => {
  for (const [algo, { ref }] of Object.entries(LIMITS)) {
    const worst = ref.hi ?? ref.seconds;
    assert.ok(worst > 0, algo);
    assert.ok(worst * 3 <= 10, algo);
    if (ref.lo !== undefined) assert.ok(ref.lo > 0 && ref.lo <= ref.hi, algo);
  }
  assert.equal(LIMITS.brute_force.ref.seconds, 0.72);
  assert.deepEqual(LIMITS.branch_and_bound.ref, { n: 14, lo: 0.097, hi: 1.89 });
  assert.equal(LIMITS.held_karp.ref.seconds, 2.15);
});

test("canRun and detailFor", () => {
  assert.equal(canRun("brute_force", 11), true);
  assert.equal(canRun("brute_force", 12), false);
  assert.equal(canRun("two_opt", 200), true);
  assert.equal(detailFor("held_karp", 7), "full");
  assert.equal(detailFor("held_karp", 8), "summary");
  assert.equal(detailFor("nearest_neighbor", 200), "full");
});

test("estimateSeconds follows each model", () => {
  const brute = estimateSeconds("brute_force", 14);
  assert.equal(brute.lo, LIMITS.brute_force.ref.seconds * 2184);
  assert.equal(brute.hi, brute.lo);
  assert.equal(estimateSeconds("brute_force", 11).lo, LIMITS.brute_force.ref.seconds);

  const heldKarp = estimateSeconds("held_karp", 20).lo / LIMITS.held_karp.ref.seconds;
  assert.ok(Math.abs(heldKarp - (2 * 400) / 361) < 1e-9);

  const { ref } = LIMITS.branch_and_bound;
  assert.deepEqual(estimateSeconds("branch_and_bound", 16), { lo: ref.lo * 9, hi: ref.hi * 9 });

  const quadratic = estimateSeconds("two_opt", 400);
  assert.ok(Math.abs(quadratic.lo - LIMITS.two_opt.ref.seconds * 4) < 1e-12);
  assert.equal(quadratic.hi, quadratic.lo);
});

test("exclusionMessage", () => {
  const brute = exclusionMessage("brute_force", "Gruba sila", 14);
  assert.equal(brute.title, "Granica: Gruba sila, najviše 11 gradova.");
  assert.ok(brute.detail.startsWith("Za 14 gradova morala bi provjeriti"));
  assert.ok(brute.detail.includes(`3${NBSP}113${NBSP}510${NBSP}400 ruta`));
  assert.ok(brute.detail.includes("U browseru bi to trajalo oko"));
  assert.equal(brute.hint, "Smanji broj gradova na 11 da ga uključiš.");

  const heldKarp = exclusionMessage("held_karp", "Held-Karp", 24);
  assert.ok(heldKarp.title.includes("najviše 19 gradova"));
  assert.ok(heldKarp.detail.includes(`Za 24 grada tabela ima 402${NBSP}653${NBSP}184 polja`));

  const bnb = exclusionMessage("branch_and_bound", "Grananje i ograničavanje", 20);
  assert.match(bnb.detail, /^Vrijeme jako zavisi od rasporeda gradova: za 20 gradova između .+ i .+\.$/);
  assert.ok(!bnb.detail.includes("oko"));

  const ants = exclusionMessage("ant_colony", "Kolonija mrava", 120);
  assert.match(ants.detail, /^Za 120 gradova računanje bi trajalo .+, a prikaz koraka ne bi bio čitljiv\.$/);
});

test("held_karp_states_are_sampled_from_the_size_that_exceeds_the_step_budget", () => {
  const states = (n) => (n - 1) * 2 ** (n - 2);
  const from = heldKarpSampledFrom();
  assert.equal(from, 14);
  assert.ok(states(from - 1) <= STEP_BUDGET.minor);
  assert.ok(states(from) > STEP_BUDGET.minor);
});
