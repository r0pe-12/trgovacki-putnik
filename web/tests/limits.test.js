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

// ── Brzina uređaja ───────────────────────────────────────────────────────────
import {
  CALIBRATION, DEVICE_BUDGET_S, deviceFactor, maxCities, noteCalibration, resetDeviceFactor, setDeviceFactor,
} from "../js/limits.js";

test("device_factor_one_keeps_the_measured_limits", () => {
  resetDeviceFactor();
  assert.equal(deviceFactor(), 1);
  for (const [algo, [max]] of Object.entries(TABLE)) assert.equal(maxCities(algo), max, algo);
  // Rezerva iz pravila zaključavanja: do tri puta sporiji uređaj ne mijenja ništa.
  setDeviceFactor(3);
  for (const [algo, [max]] of Object.entries(TABLE)) assert.equal(maxCities(algo), max, algo);
  resetDeviceFactor();
});

test("slow_device_lowers_limits_until_the_estimate_fits_the_budget", () => {
  setDeviceFactor(6);
  assert.equal(maxCities("brute_force"), 11); // 0,72 s × 6 = 4,3 s
  assert.equal(maxCities("held_karp"), 18); // 19 bi trajao 12,9 s
  assert.equal(maxCities("branch_and_bound"), 13); // najgori raspored na 14: 11,3 s
  assert.equal(maxCities("two_opt"), 200);
  setDeviceFactor(15);
  assert.equal(maxCities("brute_force"), 10);
  assert.equal(maxCities("held_karp"), 17);
  assert.equal(maxCities("branch_and_bound"), 13);
  assert.equal(maxCities("ant_colony"), 60);
  // Kvadratni modeli se spuštaju na okruglu desetinu.
  assert.equal(maxCities("simulated_annealing"), 190);
  for (const algo of Object.keys(TABLE)) {
    const n = maxCities(algo);
    assert.ok(estimateSeconds(algo, n).hi <= DEVICE_BUDGET_S, algo);
    assert.ok(n === LIMITS[algo].max || estimateSeconds(algo, n + 1).hi > DEVICE_BUDGET_S || LIMITS[algo].model === "quadratic", algo);
  }
  // Ni najsporiji uređaj ne ostaje bez algoritma.
  setDeviceFactor(1e6);
  for (const algo of Object.keys(TABLE)) assert.ok(maxCities(algo) >= 5, algo);
  resetDeviceFactor();
});

test("can_run_and_estimates_follow_the_device", () => {
  setDeviceFactor(6);
  assert.equal(canRun("held_karp", 18), true);
  assert.equal(canRun("held_karp", 19), false);
  assert.equal(estimateSeconds("held_karp", 19).lo, LIMITS.held_karp.ref.seconds * 6);
  const { ref } = LIMITS.branch_and_bound;
  assert.deepEqual(estimateSeconds("branch_and_bound", 14), { lo: ref.lo * 6, hi: ref.hi * 6 });
  resetDeviceFactor();
  assert.equal(canRun("held_karp", 19), true);
});

test("exclusion_message_names_the_device_limit", () => {
  setDeviceFactor(6);
  const message = exclusionMessage("held_karp", "Held-Karp", 19);
  assert.equal(message.title, "Granica na ovom uređaju: Held-Karp, najviše 18 gradova.");
  assert.equal(message.hint, "Smanji broj gradova na 18 da ga uključiš.");
  assert.match(message.detail, /Na ovom uređaju bi računanje trajalo oko 13 sekundi\.$/);
  // Algoritam čija granica nije spuštena zadržava staru poruku, ali procjena važi za ovaj uređaj.
  const brute = exclusionMessage("brute_force", "Gruba sila", 12);
  assert.equal(brute.title, "Granica: Gruba sila, najviše 11 gradova.");
  assert.match(brute.detail, /Na ovom uređaju bi to trajalo oko 52 sekunde\.$/);
  resetDeviceFactor();
  assert.equal(exclusionMessage("held_karp", "Held-Karp", 20).title, "Granica: Held-Karp, najviše 19 gradova.");
  assert.ok(exclusionMessage("held_karp", "Held-Karp", 20).detail.includes("U browseru bi računanje trajalo"));
});

test("calibration_turns_a_measured_time_into_the_factor", () => {
  resetDeviceFactor();
  assert.equal(CALIBRATION.algo, "held_karp");
  assert.ok(CALIBRATION.n <= 13 && CALIBRATION.refMs > 0);
  // Brži uređaj ne podiže granice iznad izmjerenih.
  assert.equal(noteCalibration(CALIBRATION.refMs / 2), 1);
  resetDeviceFactor();
  assert.equal(noteCalibration(CALIBRATION.refMs * 6), 6);
  // Kasnije mjerenje (motor se ponovo učitao) važi samo ako je brže: prvo je moglo biti ometeno.
  assert.equal(noteCalibration(CALIBRATION.refMs * 9), 6);
  assert.equal(noteCalibration(CALIBRATION.refMs * 4), 4);
  // Neispravno mjerenje se ne računa.
  assert.equal(noteCalibration(Number.NaN), 4);
  assert.equal(noteCalibration(0), 4);
  assert.equal(noteCalibration(undefined), 4);
  resetDeviceFactor();
});

test("messages_for_many_cities_stay_short_and_readable", () => {
  resetDeviceFactor();
  const brute = exclusionMessage("brute_force", "Gruba sila", 63);
  assert.equal(
    brute.detail,
    "Za 63 grada ruta ima toliko da se njihov broj piše sa 86 cifara. U browseru bi provjera trajala duže od hiljadu milijardi godina.",
  );
  const heldKarp = exclusionMessage("held_karp", "Held-Karp", 200);
  assert.equal(
    heldKarp.detail,
    "Za 200 gradova tabela ima toliko polja da se njihov broj piše sa 63 cifre. U browseru bi računanje trajalo duže od hiljadu milijardi godina.",
  );
  const bnb = exclusionMessage("branch_and_bound", "Grananje i ograničavanje", 200);
  assert.equal(bnb.detail, "Vrijeme jako zavisi od rasporeda gradova: za 200 gradova duže od hiljadu milijardi godina.");
  // Donja procjena još staje u čitljiv broj, gornja ne.
  assert.match(exclusionMessage("branch_and_bound", "Grananje i ograničavanje", 55).detail, /za 55 gradova najmanje \d[\d\u00a0]* godina\.$/);
  for (const n of [26, 40, 63, 120, 200]) {
    for (const algo of ["brute_force", "held_karp", "branch_and_bound"]) {
      const { detail } = exclusionMessage(algo, algo, n);
      assert.ok(detail.length < 170, `${algo} ${n}: ${detail.length}`);
      // Najviše 24 cifre u jednom broju (toliko ima broj ruta za 25 gradova).
      assert.ok(!/\d(\u00a0\d{3}){8,}/.test(detail), `${algo} ${n}: ${detail}`);
    }
  }
  // Početno stanje stranice (24 grada) ostaje kako je bilo.
  assert.equal(
    exclusionMessage("brute_force", "Gruba sila", 24).detail,
    `Za 24 grada morala bi provjeriti 12${NBSP}926${NBSP}008${NBSP}369${NBSP}442${NBSP}488${NBSP}320${NBSP}000 ruta. U browseru bi to trajalo oko 350${NBSP}000${NBSP}000 godina.`,
  );
});

test("device_limit_on_a_fast_algorithm_is_explained_by_time", () => {
  setDeviceFactor(20);
  try {
    const annealing = exclusionMessage("simulated_annealing", "Simulirano kaljenje", 200);
    assert.equal(annealing.title, "Granica na ovom uređaju: Simulirano kaljenje, najviše 170 gradova.");
    assert.equal(
      annealing.detail,
      `Za 200 gradova računanje bi na ovom uređaju trajalo oko 14 sekundi, a granica je ${DEVICE_BUDGET_S} sekundi po pokretanju.`,
    );
    // Mravi iznad 60 gradova: razlog je i dalje čitljivost prikaza.
    assert.match(exclusionMessage("ant_colony", "Kolonija mrava", 63).detail, /a prikaz koraka ne bi bio čitljiv\.$/);
    setDeviceFactor(100);
    assert.equal(
      exclusionMessage("ant_colony", "Kolonija mrava", 40).detail,
      `Za 40 gradova računanje bi na ovom uređaju trajalo oko 13 sekundi, a granica je ${DEVICE_BUDGET_S} sekundi po pokretanju.`,
    );
  } finally {
    resetDeviceFactor();
  }
});
