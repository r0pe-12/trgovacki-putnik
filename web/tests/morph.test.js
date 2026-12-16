import assert from "node:assert/strict";
import { test } from "node:test";

import { lerpRoute, pairRoutes, resample } from "../js/render/morph.js";

const SQUARE = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
];

function close(a, b, eps = 1e-9) {
  assert.equal(a.length, b.length);
  a.forEach((p, i) => {
    assert.ok(Math.abs(p[0] - b[i][0]) < eps && Math.abs(p[1] - b[i][1]) < eps, `tačka ${i}: ${p} ≠ ${b[i]}`);
  });
}

function sumSquares(pair) {
  return pair.from.reduce((s, p, i) => s + (p[0] - pair.to[i][0]) ** 2 + (p[1] - pair.to[i][1]) ** 2, 0);
}

test("resample_square_gives_corners_and_midpoints", () => {
  close(resample(SQUARE, 8), [
    [0, 0],
    [2, 0],
    [4, 0],
    [4, 2],
    [4, 4],
    [2, 4],
    [0, 4],
    [0, 2],
  ]);
});

test("pair_of_same_route_is_identical", () => {
  const pair = pairRoutes(SQUARE, SQUARE);
  assert.equal(pair.from.length, 128);
  assert.deepEqual(pair.from, pair.to);
});

test("shifted_start_and_reversed_route_pair_exactly", () => {
  const shifted = [SQUARE[2], SQUARE[3], SQUARE[0], SQUARE[1]];
  const reversed = [...SQUARE].reverse();
  assert.ok(sumSquares(pairRoutes(SQUARE, shifted)) < 1e-9);
  assert.ok(sumSquares(pairRoutes(SQUARE, reversed)) < 1e-9);
});

test("lerp_ends_are_from_and_to", () => {
  const other = [
    [1, 1],
    [9, 2],
    [7, 8],
  ];
  const pair = pairRoutes(SQUARE, other, 32);
  close(lerpRoute(pair, 0), pair.from);
  close(lerpRoute(pair, 1), pair.to);
  const mid = lerpRoute(pair, 0.5);
  assert.ok(Math.abs(mid[0][0] - (pair.from[0][0] + pair.to[0][0]) / 2) < 1e-12);
});

test("duplicate_neighbours_and_degenerate_routes_give_no_nan", () => {
  const dup = [
    [0, 0],
    [0, 0],
    [4, 0],
    [4, 4],
    [4, 4],
  ];
  const finite = (pts) => pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  assert.ok(finite(resample(dup, 16)));
  assert.ok(finite(lerpRoute(pairRoutes(dup, SQUARE, 16), 0.3)));
  const point = [
    [2, 2],
    [2, 2],
  ];
  const flat = resample(point, 4);
  assert.equal(flat.length, 4);
  assert.ok(finite(flat));
  assert.ok(finite(lerpRoute(pairRoutes(point, SQUARE, 8), 0.5)));
  assert.deepEqual(resample([], 4), []);
});

test("morph_samples_grow_with_cities_within_bounds", async () => {
  const { morphSamples } = await import("../js/render/morph.js");
  assert.equal(morphSamples(5), 128);
  assert.equal(morphSamples(30), 240);
  assert.equal(morphSamples(200), 512);
});
