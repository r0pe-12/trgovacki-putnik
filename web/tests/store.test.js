import assert from "node:assert/strict";
import { test } from "node:test";

import { createStore } from "../js/store.js";

test("store_starts_with_the_contract_shape", () => {
  const state = createStore().get();
  assert.deepEqual(state.points, []);
  assert.deepEqual(state.labels, []);
  assert.equal(state.metric, "euclid");
  assert.ok("view" in state && "preset" in state);
});

test("set_notifies_each_subscriber_once", () => {
  const store = createStore();
  const seen = [];
  store.subscribe((state, patch) => seen.push([state.points.length, Object.keys(patch)]));
  store.set({ points: [[0, 0]], labels: ["0"] });
  assert.deepEqual(seen, [[1, ["points", "labels"]]]);
  assert.deepEqual(store.get().points, [[0, 0]]);
  assert.equal(store.get().metric, "euclid");
});

test("subscribe_returns_unsubscribe", () => {
  const store = createStore();
  let calls = 0;
  const off = store.subscribe(() => {
    calls += 1;
  });
  store.set({ preset: "krug" });
  off();
  store.set({ preset: null });
  assert.equal(calls, 1);
});

test("a_failing_subscriber_does_not_stop_the_others", () => {
  const store = createStore();
  let calls = 0;
  store.subscribe(() => {
    throw new Error("x");
  });
  store.subscribe(() => {
    calls += 1;
  });
  const original = console.error;
  console.error = () => {};
  try {
    store.set({ preset: "krug" });
  } finally {
    console.error = original;
  }
  assert.equal(calls, 1);
});
