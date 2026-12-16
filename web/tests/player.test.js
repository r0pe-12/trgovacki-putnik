import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createPlayer, INSTANT_ABOVE, MAX_DT_MS, SPEEDS, STEP_MS,
} from "../js/player.js";
import { createFakeRun, makeSteps } from "./helpers/fake-run.js";

// Plejer nad lažnim pokretanjem; bilježi sve što javi.
function setup(batches, options = {}) {
  const run = createFakeRun(batches, { auto: options.auto ?? false });
  const log = { steps: [], calls: [], states: [], errors: [] };
  const player = createPlayer({
    run,
    onSteps: (steps, info) => {
      log.steps.push(...steps);
      log.calls.push({ count: steps.length, ...info });
    },
    onState: (state) => log.states.push(state),
    onError: (error) => log.errors.push(error),
    ...options.player,
  });
  return { run, player, log };
}

async function loaded(batches, options) {
  const ctx = setup(batches, options);
  await ctx.run.resolveNext();
  return ctx;
}

test("constants", () => {
  assert.equal(STEP_MS, 600);
  assert.equal(INSTANT_ABOVE, 8);
  assert.equal(MAX_DT_MS, 100);
  assert.deepEqual(SPEEDS, [0.25, 0.5, 1, 2, 4, 8, 16, 64, 256, 1024]);
});

test("delivers_in_order_and_ends_done", async () => {
  const all = makeSteps(1200);
  const batches = [all.slice(0, 500), all.slice(500, 1000), all.slice(1000)];
  const { run, player, log } = setup(batches, { auto: true });
  await run.flush();
  player.setSpeed(1024);
  player.play();
  for (let i = 0; i < 200 && player.state !== "done"; i += 1) {
    player.tick(100);
    await run.flush();
  }
  assert.equal(player.state, "done");
  assert.deepEqual(log.steps, all);
  assert.equal(player.index, all.length);
  assert.equal(log.calls.at(-1).index, all.length);
  assert.equal(log.states.at(-1), "done");
  player.tick(100);
  player.play();
  assert.equal(player.state, "done");
  assert.equal(log.steps.length, all.length);
});

test("one_key_step_per_600ms_at_1x", async () => {
  const { player, log } = await loaded([makeSteps(50)]);
  player.play();
  assert.equal(player.state, "playing");
  for (let i = 0; i < 5; i += 1) player.tick(100);
  assert.equal(log.steps.length, 0);
  player.tick(100);
  assert.equal(log.steps.length, 1);
  assert.deepEqual(log.calls, [{ count: 1, index: 1, instant: false }]);

  const light = await loaded([makeSteps(50)], { player: { weight: () => 0.25 } });
  light.player.play();
  for (let i = 0; i < 6; i += 1) light.player.tick(100);
  assert.equal(light.log.steps.length, 4);
});

test("weight_depends_on_step", async () => {
  const steps = [{ type: "consider" }, { type: "consider" }, { type: "swap" }, { type: "done" }];
  const pace = { consider: 0.25, swap: 1, done: 1 };
  const { player, log } = await loaded([steps], { player: { weight: (step) => pace[step.type] } });
  player.play();
  for (let i = 0; i < 3; i += 1) player.tick(100); // budžet 0,5: dva razmatranja
  assert.equal(log.steps.length, 2);
  for (let i = 0; i < 5; i += 1) player.tick(100);
  assert.equal(log.steps.length, 2);
  player.tick(100);
  assert.equal(log.steps.length, 3);
});

test("speed_scales", async () => {
  const { player, log } = await loaded([makeSteps(50)]);
  player.setSpeed(4);
  assert.equal(player.speed, 4);
  player.play();
  for (let i = 0; i < 6; i += 1) player.tick(100);
  assert.equal(log.steps.length, 4);
  player.setSpeed(0);
  player.setSpeed(Number.NaN);
  assert.equal(player.speed, 4);
});

test("pause_holds", async () => {
  const { player, log } = await loaded([makeSteps(50)]);
  for (let i = 0; i < 20; i += 1) player.tick(100);
  assert.equal(log.steps.length, 0);
  assert.equal(player.state, "paused");
  player.setSpeed(4);
  player.play();
  for (let i = 0; i < 6; i += 1) player.tick(100);
  player.pause();
  assert.equal(player.state, "paused");
  const before = log.steps.length;
  for (let i = 0; i < 20; i += 1) player.tick(100);
  assert.equal(log.steps.length, before);
  assert.deepEqual(log.states, ["playing", "paused"]);
});

test("step_once_delivers_exactly_one", async () => {
  const { player, log } = await loaded([makeSteps(50)]);
  player.stepOnce();
  assert.equal(log.steps.length, 1);
  assert.equal(player.state, "paused");
  assert.equal(player.index, 1);
  player.stepOnce();
  assert.deepEqual(log.steps.map((step) => step.i), [0, 1]);
  assert.deepEqual(log.calls.at(-1), { count: 1, index: 2, instant: false });
  player.play();
  player.stepOnce();
  assert.equal(player.state, "paused");
  assert.equal(log.steps.length, 3);
});

test("step_once_reaches_done", async () => {
  const { player, log } = await loaded([[{ type: "done" }]]);
  player.stepOnce();
  assert.equal(player.state, "done");
  player.stepOnce();
  assert.equal(log.steps.length, 1);
});

test("dt_is_clamped", async () => {
  const a = await loaded([makeSteps(400)]);
  const b = await loaded([makeSteps(400)]);
  for (const { player } of [a, b]) {
    player.setSpeed(64);
    player.play();
  }
  a.player.tick(60000);
  b.player.tick(100);
  assert.equal(a.log.steps.length, b.log.steps.length);
  assert.equal(a.log.steps.length, 10);
});

test("steps_per_tick_are_capped", async () => {
  const all = makeSteps(7000);
  const { player, log } = await loaded([all], { player: { weight: () => 0 } });
  player.play();
  player.tick(16);
  assert.equal(log.steps.length, 5000);
  assert.equal(log.calls.length, 1);
});

test("instant_flag", async () => {
  const { player, log } = await loaded([makeSteps(400)]);
  player.setSpeed(16);
  player.play();
  player.tick(100);
  assert.equal(log.calls.at(-1).instant, true);
  player.setSpeed(8);
  player.tick(100);
  assert.equal(log.calls.at(-1).instant, false);
});

test("waiting_when_buffer_empty", async () => {
  const { run, player, log } = setup([makeSteps(50)]);
  player.play();
  assert.equal(player.state, "waiting");
  for (let i = 0; i < 50; i += 1) player.tick(100);
  assert.equal(log.steps.length, 0);
  assert.equal(player.state, "waiting");
  await run.resolveNext();
  assert.equal(player.state, "playing");
  player.tick(100);
  assert.ok(log.steps.length <= 1);
  for (let i = 0; i < 5; i += 1) player.tick(100);
  assert.equal(log.steps.length, 1);
  assert.deepEqual(log.states, ["waiting", "playing"]);
});

test("waiting_again_when_playback_outruns_batches", async () => {
  const all = makeSteps(30);
  const { run, player, log } = await loaded([all.slice(0, 10), all.slice(10)]);
  player.setSpeed(1024);
  player.play();
  player.tick(100);
  assert.equal(log.steps.length, 10);
  assert.equal(player.state, "waiting");
  for (let i = 0; i < 10; i += 1) player.tick(100);
  await run.resolveNext();
  player.setSpeed(1);
  player.tick(100);
  assert.equal(log.steps.length, 10);
});

test("read_ahead_is_bounded", async () => {
  const all = makeSteps(2000);
  const batches = [all.slice(0, 500), all.slice(500, 1000), all.slice(1000, 1500), all.slice(1500)];
  const { run, player, log } = setup(batches, { player: { readAhead: 1500 } });
  assert.equal(run.calls, 1);
  await run.resolveNext(); // bafer 500 < 750
  assert.equal(run.calls, 2);
  assert.equal(run.pendingCount, 1);
  await run.resolveNext(); // bafer 1000 ≥ 750
  assert.equal(run.calls, 2);
  player.setSpeed(60); // tačno 10 koraka po pozivu
  player.play();
  for (let i = 0; i < 25; i += 1) player.tick(100); // potrošeno 250, ostaje 750
  assert.equal(log.steps.length, 250);
  assert.equal(run.calls, 2);
  player.tick(100); // ostaje manje od 750
  assert.equal(run.calls, 3);
  player.tick(100);
  assert.equal(run.calls, 3); // jedan zahtjev u isto vrijeme
});

test("no_request_after_done_batch", async () => {
  const { run, player } = await loaded([makeSteps(5)]);
  player.setSpeed(1024);
  player.play();
  player.tick(100);
  assert.equal(player.state, "done");
  assert.equal(run.calls, 1);
});

test("batch_after_destroy_is_ignored", async () => {
  const { run, player, log } = setup([makeSteps(50)]);
  player.play();
  player.destroy();
  await run.resolveNext();
  player.tick(100);
  player.stepOnce();
  player.play();
  for (let i = 0; i < 10; i += 1) player.tick(100);
  assert.equal(log.steps.length, 0);
  assert.equal(log.errors.length, 0);
  assert.equal(run.calls, 1);
  assert.deepEqual(log.states, ["waiting"]);
});

test("error_reported_once", async () => {
  const { run, player, log } = setup([makeSteps(50)]);
  player.play();
  const failure = new Error("python");
  await run.rejectNext(failure);
  assert.equal(player.state, "error");
  assert.deepEqual(log.errors, [failure]);
  player.tick(100);
  player.play();
  player.stepOnce();
  await run.flush();
  assert.equal(player.state, "error");
  assert.equal(log.errors.length, 1);
  assert.equal(run.calls, 1);
});

test("error_after_destroy_is_ignored", async () => {
  const { run, player, log } = setup([makeSteps(50)]);
  player.destroy();
  await run.rejectNext(new Error("cancelled"));
  assert.equal(log.errors.length, 0);
});
