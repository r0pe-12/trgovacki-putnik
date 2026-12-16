import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  WORLD_VIEW,
  circleLayout,
  clusterLayout,
  randomLayout,
  schoolLayout,
} from "../js/layouts.js";

const registry = JSON.parse(
  readFileSync(new URL("../data/registry.json", import.meta.url), "utf8"),
);

function inside(points) {
  for (const [x, y] of points) {
    assert.ok(x >= WORLD_VIEW.xmin && x <= WORLD_VIEW.xmax, `x = ${x}`);
    assert.ok(y >= WORLD_VIEW.ymin && y <= WORLD_VIEW.ymax, `y = ${y}`);
  }
}

test("layouts_are_repeatable_for_the_same_seed", () => {
  assert.deepEqual(randomLayout(24, 7), randomLayout(24, 7));
  assert.deepEqual(clusterLayout(30, 7), clusterLayout(30, 7));
  assert.notDeepEqual(randomLayout(24, 7), randomLayout(24, 8));
  assert.notDeepEqual(clusterLayout(30, 7), clusterLayout(30, 8));
});

test("layouts_have_the_requested_size_and_stay_in_the_world", () => {
  assert.equal(randomLayout(undefined, 1).length, 24);
  assert.equal(circleLayout().length, 12);
  assert.equal(clusterLayout(undefined, 1).length, 30);
  for (const n of [0, 1, 5, 200]) {
    for (const points of [randomLayout(n, 3), circleLayout(n), clusterLayout(n, 3)]) {
      assert.equal(points.length, n);
      inside(points);
    }
  }
});

test("circle_points_are_equally_far_from_the_centre", () => {
  const points = circleLayout(12);
  const cx = (WORLD_VIEW.xmin + WORLD_VIEW.xmax) / 2;
  const cy = (WORLD_VIEW.ymin + WORLD_VIEW.ymax) / 2;
  const radii = points.map(([x, y]) => Math.hypot(x - cx, y - cy));
  for (const r of radii) assert.ok(Math.abs(r - radii[0]) < 1e-9);
  assert.ok(radii[0] > 0.2);
});

test("school_layout_uses_registry_points_and_letters", () => {
  const school = schoolLayout(registry);
  assert.deepEqual(school.points, registry.school.points);
  assert.deepEqual(school.labels, ["A", "B", "C", "D", "E"]);
  for (const [x, y] of school.points) {
    assert.ok(x > school.view.xmin && x < school.view.xmax);
    assert.ok(y > school.view.ymin && y < school.view.ymax);
  }
});
