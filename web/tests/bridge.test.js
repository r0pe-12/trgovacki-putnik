import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { createEngine, EngineError, MAX_BATCH_BYTES } from "../js/engine/bridge.js";
import { createFakeWorkerCtor, READY } from "./helpers/fake-worker.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));
const POINTS = [[0, 0], [1, 0], [1, 1], [0, 1]];

function setup({ ready = true, ...options } = {}) {
  const { Ctor, instances } = createFakeWorkerCtor();
  const engine = createEngine({ workerUrl: "worker.js", WorkerCtor: Ctor, ...options });
  if (ready) instances[0].emit(READY);
  return { engine, instances, worker: () => instances.at(-1) };
}

// Odgovara na posljednju poslatu poruku datog tipa.
function reply(worker, type, json) {
  const message = worker.sent.findLast((m) => m.type === type);
  assert.ok(message, `nema poslate poruke ${type}`);
  worker.emit({ id: message.id, ok: true, json: JSON.stringify(json) });
  return message;
}

async function openRun(ctx, options = {}) {
  const promise = ctx.engine.startRun({ algo: "two_opt", points: POINTS, ...options });
  await tick();
  reply(ctx.worker(), "start", { n: POINTS.length });
  return promise;
}

async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("obećanje nije odbijeno");
}

test("ready_resolves_on_ready_message", async () => {
  const ctx = setup({ ready: false });
  const states = [];
  ctx.engine.onState((state) => states.push(state));
  assert.equal(ctx.engine.state, "loading");
  assert.equal(ctx.engine.info, null);
  assert.deepEqual(ctx.instances[0].options, { type: "module" });
  const ready = ctx.engine.ready();
  ctx.worker().emit(READY);
  await ready;
  assert.equal(ctx.engine.state, "ready");
  assert.deepEqual(states, ["ready"]);
  assert.deepEqual(ctx.engine.info, {
    pyodide: "314.0.8",
    python: "3.14.2",
    loadMs: READY.loadMs,
    calibrationMs: null,
  });
  await ctx.engine.ready();
});

test("init_error_sets_failed", async () => {
  const ctx = setup({ ready: false });
  const ready = ctx.engine.ready();
  const queued = ctx.engine.randomPoints(5, 1);
  ctx.worker().emit({ type: "init-error", message: "nema fajla" });
  const error = await rejection(ready);
  assert.ok(error instanceof EngineError);
  assert.equal(error.kind, "init");
  assert.equal(ctx.engine.state, "failed");
  assert.equal(ctx.engine.error, "nema fajla");
  assert.equal((await rejection(queued)).kind, "init");
  assert.equal((await rejection(ctx.engine.ready())).kind, "init");
  assert.equal((await rejection(ctx.engine.randomPoints(5, 1))).kind, "init");
});

test("worker_error_while_loading_sets_failed", async () => {
  const ctx = setup({ ready: false });
  ctx.worker().emitError("modul nije učitan");
  assert.equal(ctx.engine.state, "failed");
  assert.equal(ctx.engine.error, "modul nije učitan");
});

test("retry_creates_new_worker", async () => {
  const ctx = setup({ ready: false });
  const first = ctx.worker();
  first.emit({ type: "init-error", message: "nema fajla" });
  await rejection(ctx.engine.ready());
  ctx.engine.retry();
  assert.equal(ctx.instances.length, 2);
  assert.equal(first.terminated, true);
  assert.equal(ctx.engine.state, "loading");
  assert.equal(ctx.engine.error, null);
  ctx.worker().emit(READY);
  await ctx.engine.ready();
  assert.equal(ctx.engine.state, "ready");
});

test("requests_before_ready_are_queued", async () => {
  const ctx = setup({ ready: false });
  const promise = ctx.engine.startRun({ algo: "two_opt", points: POINTS });
  await tick();
  assert.equal(ctx.worker().sent.length, 0);
  ctx.worker().emit(READY);
  await tick();
  assert.equal(ctx.worker().sent.length, 1);
  assert.equal(ctx.worker().sent[0].type, "start");
  reply(ctx.worker(), "start", { n: 4 });
  assert.equal((await promise).n, 4);
});

test("start_run_resolves_with_n", async () => {
  const ctx = setup();
  const run = await openRun(ctx, { params: { initial: null } });
  assert.equal(run.n, 4);
  const sent = ctx.worker().sent[0];
  assert.equal(sent.runId, run.id);
  assert.deepEqual(
    { ...sent, id: 0, runId: 0 },
    {
      id: 0,
      type: "start",
      runId: 0,
      algo: "two_opt",
      points: POINTS,
      metric: "euclid",
      detail: "full",
      params: { initial: null },
      minorBudget: 40000,
      keyBudget: 10000,
      count: true,
    },
  );
  const other = await openRun(ctx);
  assert.notEqual(other.id, run.id);
});

test("next_parses_json_batch", async () => {
  const ctx = setup();
  const run = await openRun(ctx);
  const next = run.next();
  await tick();
  const sent = reply(ctx.worker(), "batch", {
    steps: [{ type: "done", work: 3, order: [0, 1, 2, 3], length: 4 }],
    done: true,
  });
  assert.equal(sent.runId, run.id);
  assert.equal(sent.maxSteps, 500);
  assert.equal(sent.maxBytes, MAX_BATCH_BYTES);
  const batch = await next;
  assert.equal(batch.done, true);
  assert.deepEqual(batch.steps[0].order, [0, 1, 2, 3]);
  run.next(20);
  await tick();
  assert.equal(ctx.worker().sent.at(-1).maxSteps, 20);
});

test("python_error_keeps_engine_ready", async () => {
  const ctx = setup();
  const promise = ctx.engine.solve({ algo: "two_opt", points: POINTS, params: { brzina: 1 } });
  await tick();
  const sent = ctx.worker().sent[0];
  ctx.worker().emit({
    id: sent.id,
    ok: false,
    error: { kind: "python", message: "nepoznat parametar 'brzina'" },
  });
  const error = await rejection(promise);
  assert.equal(error.kind, "python");
  assert.equal(error.message, "nepoznat parametar 'brzina'");
  assert.equal(ctx.engine.state, "ready");
  assert.equal(ctx.instances.length, 1);
  const again = ctx.engine.randomPoints(3, 1);
  await tick();
  reply(ctx.worker(), "randomPoints", [[0, 0]]);
  assert.deepEqual(await again, [[0, 0]]);
});

test("late_reply_for_cancelled_run_is_ignored", async () => {
  const ctx = setup();
  const run = await openRun(ctx);
  let settled = 0;
  const next = run.next().finally(() => (settled += 1));
  await tick();
  const batch = ctx.worker().sent.find((m) => m.type === "batch");
  run.cancel();
  const error = await rejection(next);
  assert.equal(error.kind, "cancelled");
  const cancel = ctx.worker().sent.find((m) => m.type === "cancel");
  assert.equal(cancel.runId, run.id);
  ctx.worker().emit({ id: batch.id, ok: true, json: '{"steps":[{"type":"done"}],"done":true}' });
  ctx.worker().emit({ id: cancel.id, ok: true, json: "null" });
  await tick();
  assert.equal(settled, 1);
  assert.equal(ctx.engine.state, "ready");
  assert.equal((await rejection(run.next())).kind, "cancelled");
  run.cancel();
  assert.equal(ctx.worker().sent.filter((m) => m.type === "cancel").length, 1);
});

test("total_event_resolves_run_total", async () => {
  const ctx = setup();
  const run = await openRun(ctx);
  const other = await openRun(ctx);
  let otherTotal = null;
  other.total.then((value) => (otherTotal = value));
  ctx.worker().emit({ type: "total", runId: run.id, steps: 1021, work: 31623 });
  assert.deepEqual(await run.total, { steps: 1021, work: 31623 });
  await tick();
  assert.equal(otherTotal, null);
});

test("solve_timeout_restarts_worker", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const ctx = setup();
    const first = ctx.worker();
    const solve = ctx.engine.solve({ algo: "branch_and_bound", points: POINTS });
    const other = ctx.engine.randomPoints(5, 1);
    const solveError = rejection(solve);
    const otherError = rejection(other);
    assert.equal(first.sent[0].type, "solve");
    assert.equal(first.sent[0].minTotalMs, 50);
    mock.timers.tick(19999);
    assert.equal(first.terminated, false);
    mock.timers.tick(1);
    assert.equal((await solveError).kind, "timeout");
    assert.equal((await otherError).kind, "aborted");
    assert.equal(first.terminated, true);
    assert.equal(ctx.instances.length, 2);
    assert.equal(ctx.engine.state, "loading");
    ctx.worker().emit(READY);
    assert.equal(ctx.engine.state, "ready");
  } finally {
    mock.timers.reset();
  }
});

test("solve_reply_clears_timeout", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const ctx = setup();
    const solve = ctx.engine.solve({ algo: "two_opt", points: POINTS });
    reply(ctx.worker(), "solve", { order: [0, 1, 2, 3], length: 4, ms: 0.1, runs: 500 });
    assert.deepEqual(await solve, { order: [0, 1, 2, 3], length: 4, ms: 0.1, runs: 500 });
    mock.timers.tick(60000);
    assert.equal(ctx.instances.length, 1);
  } finally {
    mock.timers.reset();
  }
});

test("abort_solve_rejects_pending", async () => {
  const ctx = setup();
  const run = await openRun(ctx);
  const solve = ctx.engine.solve({ algo: "held_karp", points: POINTS });
  const next = run.next();
  await tick();
  const first = ctx.worker();
  ctx.engine.abortSolve();
  assert.equal((await rejection(solve)).kind, "aborted");
  assert.equal((await rejection(next)).kind, "aborted");
  assert.equal(first.terminated, true);
  assert.equal(ctx.instances.length, 2);
  // Pokretanje iz ugašene niti više ne postoji.
  assert.equal((await rejection(run.next())).kind, "aborted");
  // Odgovor ugašene niti se ne čita.
  first.emit(READY);
  assert.equal(ctx.engine.state, "loading");
});

test("ready_hands_the_calibration_to_on_ready_before_listeners", () => {
  const order = [];
  const { Ctor, instances } = createFakeWorkerCtor();
  const engine = createEngine({
    workerUrl: "worker.js",
    WorkerCtor: Ctor,
    onReady: (info) => order.push(["onReady", info.calibrationMs, engine.state]),
  });
  engine.onState((state) => order.push(["state", state]));
  instances[0].emit({ ...READY, calibrationMs: 99 });
  assert.deepEqual(order, [["onReady", 99, "loading"], ["state", "ready"]]);
  assert.equal(engine.info.calibrationMs, 99);
  // Nit bez mjerenja (stariji worker): polje je null, a onReady se i dalje zove.
  engine.retry();
  instances[1].emit(READY);
  assert.equal(engine.info.calibrationMs, null);
  assert.equal(order.filter(([kind]) => kind === "onReady").length, 2);
});
