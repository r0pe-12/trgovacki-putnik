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

// ── Raspored po obliku platna (telefon i tablet) ─────────────────────────────
import { viewFor, worldWidthFor } from "../js/layouts.js";

test("world_width_stays_at_the_design_value_on_the_desktop_layout", () => {
  assert.equal(worldWidthFor({ width: 848, height: 540, pad: 28, adaptive: false }), 1.6);
  assert.equal(worldWidthFor({ width: 688, height: 540, pad: 28, adaptive: false }), 1.6);
  assert.deepEqual(viewFor(1.6), WORLD_VIEW);
});

test("world_width_follows_the_canvas_on_small_screens", () => {
  // Uspravan telefon: platno 358 × 400, polje 302 × 344.
  assert.equal(worldWidthFor({ width: 358, height: 400, pad: 28, adaptive: true }), 0.9);
  // Položen telefon: široko i nisko platno, do najviše 2,4.
  assert.equal(worldWidthFor({ width: 812, height: 240, pad: 28, adaptive: true }), 2.4);
  // Tablet: blizu odnosa iz dizajna.
  assert.equal(worldWidthFor({ width: 720, height: 480, pad: 28, adaptive: true }), 1.55);
  // Vrlo usko platno ne ide ispod 0,8; platno bez veličine daje vrijednost iz dizajna.
  assert.equal(worldWidthFor({ width: 200, height: 600, pad: 28, adaptive: true }), 0.8);
  assert.equal(worldWidthFor({ width: 0, height: 0, pad: 28, adaptive: true }), 1.6);
  assert.deepEqual(viewFor(0.9), { xmin: 0, xmax: 0.9, ymin: 0, ymax: 1 });
});

test("layouts_fill_a_narrow_world", () => {
  const within = (points, width) => {
    for (const [x, y] of points) {
      assert.ok(x >= 0.03 && x <= width - 0.03, `x = ${x}`);
      assert.ok(y >= 0 && y <= 1, `y = ${y}`);
    }
  };
  for (const width of [0.8, 0.9, 2.4]) {
    within(randomLayout(24, 3, width), width);
    within(circleLayout(12, width), width);
    within(clusterLayout(30, 3, width), width);
    // Raspored koristi širinu svijeta, ne samo njegov lijevi dio.
    const xs = randomLayout(24, 3, width).map(([x]) => x);
    assert.ok(Math.max(...xs) - Math.min(...xs) > width * 0.6, `width ${width}`);
  }
  // Bez zadate širine sve ostaje kao prije.
  assert.deepEqual(randomLayout(24, 7), randomLayout(24, 7, 1.6));
  assert.deepEqual(circleLayout(12), circleLayout(12, 1.6));
  assert.deepEqual(clusterLayout(30, 7), clusterLayout(30, 7, 1.6));
});
