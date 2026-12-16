import assert from "node:assert/strict";
import { test } from "node:test";

import { createMotion } from "../js/motion.js";

// Lažni sat i lažni requestAnimationFrame: sličice se puštaju ručno.
function clock() {
  let time = 0;
  let nextId = 1;
  const queue = new Map();
  return {
    now: () => time,
    raf: (cb) => {
      queue.set(nextId, cb);
      return nextId++;
    },
    cancelRaf: (id) => queue.delete(id),
    frame(ms) {
      time += ms;
      const callbacks = [...queue.values()];
      queue.clear();
      for (const cb of callbacks) cb(time);
    },
    get pending() {
      return queue.size;
    },
  };
}

// Lažni GSAP: pamti poziv i pušta se ručno.
function fakeGsap() {
  const calls = [];
  return {
    calls,
    to(target, vars) {
      const call = { target, vars, killed: false };
      calls.push(call);
      return {
        kill() {
          call.killed = true;
        },
      };
    },
    advance(call, t) {
      if (call.killed) return;
      call.target.t = t;
      call.vars.onUpdate?.();
      if (t >= 1) call.vars.onComplete?.();
    },
  };
}

test("reduced_tween_updates_once_immediately", () => {
  const c = clock();
  const gsap = fakeGsap();
  const motion = createMotion({ gsap, reduced: true, ...c });
  const seen = [];
  let done = 0;
  motion.tween(500, (t) => seen.push(t), { onDone: () => done++ });
  assert.deepEqual(seen, [1]);
  assert.equal(done, 1);
  assert.equal(c.pending, 0);
  assert.equal(gsap.calls.length, 0);
});

test("tween_without_gsap_is_instant", () => {
  const c = clock();
  const motion = createMotion({ gsap: null, reduced: false, ...c });
  const seen = [];
  motion.tween(500, (t) => seen.push(t));
  assert.deepEqual(seen, [1]);
  assert.equal(c.pending, 0);
});

test("tween_with_gsap_runs_and_finishes_once", () => {
  const gsap = fakeGsap();
  const motion = createMotion({ gsap, reduced: false, ...clock() });
  const seen = [];
  let done = 0;
  motion.tween(240, (t) => seen.push(t), { ease: "inOut", onDone: () => done++ });
  assert.deepEqual(seen, []);
  assert.equal(gsap.calls[0].vars.duration, 0.24);
  gsap.advance(gsap.calls[0], 0.5);
  gsap.advance(gsap.calls[0], 1);
  assert.deepEqual(seen, [0.5, 1]);
  assert.equal(done, 1);
});

test("roll_reduced_writes_final_value_through_format", () => {
  const motion = createMotion({ gsap: fakeGsap(), reduced: true, ...clock() });
  const el = { textContent: "" };
  const format = (x) => `<${x}>`;
  motion.roll(el, 10, { format });
  assert.equal(el.textContent, "<10>");
  motion.roll(el, 250, { format });
  assert.equal(el.textContent, "<250>");
});

test("roll_with_gsap_counts_whole_numbers_to_the_target", () => {
  const gsap = fakeGsap();
  const motion = createMotion({ gsap, reduced: false, ...clock() });
  const el = { textContent: "" };
  motion.roll(el, 100);
  assert.equal(el.textContent, "100");
  motion.roll(el, 201);
  gsap.advance(gsap.calls[0], 0.5);
  assert.equal(el.textContent, "151");
  gsap.advance(gsap.calls[0], 1);
  assert.equal(el.textContent, "201");
});

test("cancel_stops_further_updates", () => {
  const gsap = fakeGsap();
  const motion = createMotion({ gsap, reduced: false, ...clock() });
  const seen = [];
  let done = 0;
  const handle = motion.tween(300, (t) => seen.push(t), { onDone: () => done++ });
  gsap.advance(gsap.calls[0], 0.25);
  handle.cancel();
  assert.equal(gsap.calls[0].killed, true);
  gsap.advance(gsap.calls[0], 1);
  handle.cancel();
  assert.deepEqual(seen, [0.25]);
  assert.equal(done, 0);
});

test("reduced_can_change_while_running", () => {
  const gsap = fakeGsap();
  const motion = createMotion({ gsap, reduced: false, ...clock() });
  motion.reduced = true;
  const seen = [];
  motion.tween(300, (t) => seen.push(t));
  assert.deepEqual(seen, [1]);
});
