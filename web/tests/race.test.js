import assert from "node:assert/strict";
import { test } from "node:test";

import { EngineError } from "../js/engine/bridge.js";
import { createRaceClock, needleJump, RACE_SPEEDS, scaleMaxExp, scalePos } from "../js/race-clock.js";
import { prepare, takeUntil } from "../js/sections/race.js";

test("clock_grows_tenfold_every_two_seconds", () => {
  const clock = createRaceClock();
  assert.equal(clock.work, 1);
  for (let i = 0; i < 90; i += 1) clock.advance(100, 1);
  assert.ok(Math.abs(clock.work - 10 ** 4.5) < 0.01, String(clock.work));
  assert.ok(Math.abs(clock.logWork - 4.5) < 1e-9);
  clock.reset();
  assert.equal(clock.logWork, 0);
  assert.equal(clock.work, 1);
});

test("clock_clamps_dt", () => {
  const a = createRaceClock();
  const b = createRaceClock();
  a.advance(60000, 1);
  b.advance(100, 1);
  assert.equal(a.logWork, b.logWork);
  assert.equal(a.work, b.work);
});

test("clock_speed_and_finish", () => {
  const clock = createRaceClock();
  clock.advance(100, 8);
  assert.ok(Math.abs(clock.logWork - 0.4) < 1e-12);
  clock.finishAt(6);
  assert.equal(clock.logWork, 6);
  assert.equal(clock.work, 1e6);
  assert.deepEqual(RACE_SPEEDS, [0.25, 0.5, 1, 2, 4, 8]);
});

test("clock_holds_at_work_that_has_arrived", () => {
  const clock = createRaceClock();
  for (let i = 0; i < 40; i += 1) clock.advance(100, 1); // 10^2
  assert.equal(clock.holdAt(1000), false);
  assert.ok(Math.abs(clock.work - 100) < 1e-9);
  assert.equal(clock.holdAt(10), true);
  assert.ok(Math.abs(clock.work - 10) < 1e-9);
  clock.advance(100, 1);
  const before = clock.logWork;
  clock.advance(100, 1);
  // Ne vraća se ispod vrijednosti prije koraka.
  assert.equal(clock.holdAt(0, before), true);
  assert.equal(clock.logWork, before);
  assert.equal(clock.holdAt(Infinity), false);
});

test("needle_jump_goes_from_current_work_to_the_end", () => {
  assert.equal(needleJump(2, 6, 0), 2);
  assert.equal(needleJump(2, 6, 0.5), 4);
  assert.equal(needleJump(2, 6, 1), 6);
  // t van opsega i sat koji je već na kraju: kazaljka ne ide nazad ni preko kraja.
  assert.equal(needleJump(2, 6, 3), 6);
  assert.equal(needleJump(2, 6, -1), 2);
  assert.equal(needleJump(7, 6, 0.5), 6);
});

test("scale_max_exp_and_pos", () => {
  assert.equal(scaleMaxExp([91, 319527]), 6);
  assert.equal(scaleMaxExp([5]), 1);
  assert.equal(scaleMaxExp([]), 1);
  assert.equal(scaleMaxExp([1000]), 3);
  assert.equal(scalePos(1000, 6), 0.5);
  assert.equal(scalePos(0, 6), 0);
  assert.equal(scalePos(1e9, 6), 1);
});

test("take_until_returns_only_steps_within_work", () => {
  const buffer = [{ work: 1 }, { work: 5 }, { work: 5 }, { work: 9 }, { work: 20 }];
  const taken = takeUntil(buffer, 5);
  assert.deepEqual(taken, [{ work: 1 }, { work: 5 }, { work: 5 }]);
  assert.deepEqual(buffer, [{ work: 9 }, { work: 20 }]);
  assert.deepEqual(takeUntil(buffer, 8), []);
  assert.equal(buffer.length, 2);
  assert.equal(takeUntil(buffer, 100).length, 2);
  assert.equal(buffer.length, 0);
});

// Lažni motor: bilježi pozive; `fail` zadaje koji solve odbija i čime.
function fakeEngine({ fail = {}, hangTotal = [] } = {}) {
  const calls = [];
  const runs = [];
  return {
    calls,
    runs,
    state: "ready",
    ready: () => Promise.resolve(),
    async solve(options) {
      calls.push(["solve", options.algo, options.minTotalMs]);
      if (fail[options.algo]) throw fail[options.algo];
      return { order: [0, 1, 2, 3], length: 4, ms: 0.5, runs: 100 };
    },
    async startRun(options) {
      calls.push(["startRun", options.algo, options.detail, options.count]);
      const run = {
        algo: options.algo,
        cancelled: false,
        total: hangTotal.includes(options.algo)
          ? new Promise(() => {})
          : Promise.resolve({ steps: 7, work: 91 }),
        cancel() {
          run.cancelled = true;
        },
      };
      runs.push(run);
      return run;
    },
  };
}

const POINTS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const people = (...names) => names.map((algo) => ({ algo, title: algo }));

test("prepare_calls_solve_then_start_run_for_each", async () => {
  const engine = fakeEngine();
  const progress = [];
  const prepared = await prepare(engine, people("mst_approx", "nearest_neighbor", "two_opt"), POINTS,
    (info) => progress.push(info.algo));
  assert.deepEqual(engine.calls, [
    ["solve", "mst_approx", 50], ["startRun", "mst_approx", "summary", true],
    ["solve", "nearest_neighbor", 50], ["startRun", "nearest_neighbor", "summary", true],
    ["solve", "two_opt", 50], ["startRun", "two_opt", "summary", true],
  ]);
  assert.deepEqual(progress, ["mst_approx", "nearest_neighbor", "two_opt"]);
  assert.equal(prepared.length, 3);
  for (const item of prepared) {
    assert.equal(item.ok, true);
    assert.equal(item.totalWork, 91);
    assert.equal(item.totalSteps, 7);
    assert.equal(item.length, 4);
    assert.equal(item.ms, 0.5);
    assert.deepEqual(item.order, [0, 1, 2, 3]);
    assert.ok(item.run);
  }
});

test("timed_out_participant_is_excluded", async () => {
  const engine = fakeEngine({ fail: { held_karp: new EngineError("timeout", "predugo") } });
  const prepared = await prepare(engine, people("nearest_neighbor", "held_karp", "two_opt"), POINTS, () => {});
  assert.deepEqual(prepared.map((item) => item.ok), [true, false, true]);
  assert.equal(prepared[1].algo, "held_karp");
  assert.equal(prepared[1].reason, "prekinuto poslije 20 s");
  // Motor se poslije prekida ponovo učitao, pa je ranije pokretanje napravljeno ponovo.
  const starts = engine.calls.filter(([kind, algo]) => kind === "startRun" && algo === "nearest_neighbor");
  assert.equal(starts.length, 2);
  assert.notEqual(prepared[0].run, engine.runs[0]);
  assert.equal(prepared[0].run.cancelled, false);
});

test("counting_that_never_ends_excludes_participant", async () => {
  const engine = fakeEngine({ hangTotal: ["ant_colony"] });
  const prepared = await prepare(engine, people("ant_colony", "two_opt"), POINTS, () => {}, { timeoutMs: 20 });
  assert.equal(prepared[0].ok, false);
  assert.equal(prepared[0].reason, "prekinuto poslije 20 s");
  assert.equal(engine.runs[0].cancelled, true);
  assert.equal(prepared[1].ok, true);
});

test("python_error_excludes_only_that_participant", async () => {
  const engine = fakeEngine({ fail: { two_opt: new EngineError("python", "loš parametar") } });
  const prepared = await prepare(engine, people("two_opt", "mst_approx"), POINTS, () => {});
  assert.equal(prepared[0].ok, false);
  assert.match(prepared[0].reason, /loš parametar/);
  assert.equal(prepared[1].ok, true);
});

test("cancelled_preparation_rejects", async () => {
  const engine = fakeEngine({ fail: { two_opt: new EngineError("aborted", "prekid") } });
  await assert.rejects(prepare(engine, people("two_opt"), POINTS, () => {}), (error) => error.kind === "aborted");
});

// ── Skala na uskom ekranu i izbor oznake dodirom ─────────────────────────────
import { nearestIndex, tickLabelled } from "../js/race-clock.js";

test("sparse_scale_labels_every_other_decade_and_always_the_last", () => {
  const shown = (maxExp, sparse) => Array.from({ length: maxExp + 1 }, (_, exp) => tickLabelled(exp, maxExp, sparse));
  assert.deepEqual(shown(4, false), [true, true, true, true, true]);
  assert.deepEqual(shown(6, true), [true, false, true, false, true, false, true]);
  assert.deepEqual(shown(7, true), [false, true, false, true, false, true, false, true]);
});

test("nearest_index_picks_the_closest_mark", () => {
  assert.equal(nearestIndex([10, 40, 90], 35), 1);
  assert.equal(nearestIndex([10, 40, 90], 0), 0);
  assert.equal(nearestIndex([10, 40, 90], 500), 2);
  assert.equal(nearestIndex([], 5), -1);
});

// ── Isključeni učesnici i brzina uređaja ─────────────────────────────────────
import { resetDeviceFactor, setDeviceFactor } from "../js/limits.js";
import { laneOff } from "../js/sections/race.js";

test("race_exclusion_follows_the_device_limit_at_the_time_it_is_asked", () => {
  const info = { name: "brute_force", title: "Gruba sila" };
  assert.equal(laneOff(info, true, 0), null);
  assert.equal(laneOff(info, true, 11), null);
  assert.match(laneOff(info, true, 24).title, /^Granica: Gruba sila, najviše 11 gradova/);
  // Brzina uređaja stiže tek kad se Python učita: poruka sastavljena prije toga ne važi.
  setDeviceFactor(20);
  try {
    assert.match(laneOff(info, true, 11).title, /^Granica na ovom uređaju: Gruba sila, najviše 10 gradova/);
    assert.equal(laneOff(info, true, 10), null);
  } finally {
    resetDeviceFactor();
  }
  assert.equal(laneOff(info, false, 5).title, "Prikaz koraka još nije dodat.");
});
