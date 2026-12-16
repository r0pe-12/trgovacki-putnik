// Vremenska linija uvoda nad stvarnim snimkom web/data/intro-steps.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { REST_MS, SWAP_MS, introFrame } from "../js/sections/intro.js";

const data = JSON.parse(readFileSync(new URL("../data/intro-steps.json", import.meta.url), "utf8"));
const N = data.swaps.length;

test("starts_with_highlight_of_first_swap", () => {
  const frame = introFrame(data, 0);
  assert.equal(frame.swapIndex, 0);
  assert.equal(frame.phase, "highlight");
  assert.equal(frame.t, 0);
  assert.deepEqual(frame.order, data.initial);
  assert.equal(frame.length, data.initial_length);
});

test("morph_starts_at_60_ms", () => {
  assert.equal(introFrame(data, 59).phase, "highlight");
  const frame = introFrame(data, 60);
  assert.equal(frame.phase, "morph");
  assert.equal(frame.t, 0);
  assert.deepEqual(frame.order, data.initial);
  assert.ok(Math.abs(introFrame(data, 120).t - 0.5) < 1e-9);
});

test("swap_index_follows_time", () => {
  for (const k of [1, 2, 57, N - 1]) {
    const frame = introFrame(data, SWAP_MS * k);
    assert.equal(frame.swapIndex, k);
    assert.equal(frame.phase, "highlight");
    assert.deepEqual(frame.order, data.swaps[k - 1].order);
    assert.equal(frame.length, data.swaps[k - 1].length);
  }
});

test("rests_on_final_route_after_last_swap", () => {
  for (const time of [SWAP_MS * N, SWAP_MS * N + REST_MS - 1]) {
    const frame = introFrame(data, time);
    assert.equal(frame.phase, "rest");
    assert.equal(frame.swapIndex, N);
    assert.equal(frame.length, data.final_length);
    assert.deepEqual(frame.order, data.swaps[N - 1].order);
  }
});

test("time_wraps_after_full_cycle", () => {
  const cycle = SWAP_MS * N + REST_MS;
  assert.deepEqual(introFrame(data, cycle), introFrame(data, 0));
  assert.deepEqual(introFrame(data, cycle * 3 + 200), introFrame(data, 200));
  // Negativno ili neispravno vrijeme ne ruši prikaz.
  assert.equal(introFrame(data, -5).swapIndex, 0);
  assert.equal(introFrame(data, Number.NaN).swapIndex, 0);
});

test("recording_without_swaps_rests", () => {
  const empty = { ...data, swaps: [], final_length: data.initial_length };
  const frame = introFrame(empty, 500);
  assert.equal(frame.phase, "rest");
  assert.deepEqual(frame.order, data.initial);
});
