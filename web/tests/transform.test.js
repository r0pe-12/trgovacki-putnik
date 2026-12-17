import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fitView, makeTransform } from "../js/render/transform.js";

const registry = JSON.parse(
  readFileSync(new URL("../data/registry.json", import.meta.url), "utf8"),
);
const VIEW = { xmin: 0, xmax: 1.6, ymin: 0, ymax: 1 };
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

test("round_trip_returns_the_point", () => {
  const t = makeTransform(VIEW, 848, 540, 28);
  for (const [x, y] of [[0, 0], [1.6, 1], [0.37, 0.81], [-2, 5]]) {
    const [px, py] = t.toScreen(x, y);
    const [wx, wy] = t.toWorld(px, py);
    close(wx, x);
    close(wy, y);
  }
});

test("scale_is_equal_on_both_axes", () => {
  for (const [w, h] of [[848, 540], [468, 540], [300, 184]]) {
    const t = makeTransform(VIEW, w, h, 12);
    const [x0, y0] = t.toScreen(0, 0);
    const [x1, y1] = t.toScreen(1, 1);
    close(x1 - x0, t.scale, 1e-9);
    close(y0 - y1, t.scale, 1e-9);
  }
});

test("y_grows_upwards", () => {
  const t = makeTransform(VIEW, 848, 540, 28);
  assert.ok(t.toScreen(0.5, 0.9)[1] < t.toScreen(0.5, 0.1)[1]);
});

test("view_fits_inside_the_padding", () => {
  const t = makeTransform(VIEW, 848, 540, 28);
  for (const [x, y] of [[0, 0], [1.6, 0], [0, 1], [1.6, 1]]) {
    const [px, py] = t.toScreen(x, y);
    assert.ok(px >= 28 - 1e-9 && px <= 820 + 1e-9);
    assert.ok(py >= 28 - 1e-9 && py <= 512 + 1e-9);
  }
});

test("transform_survives_zero_size_bounds", () => {
  const same = Array.from({ length: 5 }, () => [0.3, 0.7]);
  for (const points of [[], [[2, 3]], same]) {
    const view = fitView(points, 1.6);
    for (const value of Object.values(view)) assert.ok(Number.isFinite(value));
    assert.ok(view.xmax - view.xmin > 0);
    assert.ok(view.ymax - view.ymin > 0);
    const t = makeTransform(view, 848, 540, 28);
    assert.ok(Number.isFinite(t.scale) && t.scale > 0);
    for (const [x, y] of points) {
      const [px, py] = t.toScreen(x, y);
      assert.ok(Number.isFinite(px) && Number.isFinite(py));
    }
  }
  // Platno bez veličine (skrivena sekcija) ne smije dati NaN.
  const flat = makeTransform(VIEW, 0, 0, 28);
  assert.ok(flat.toScreen(1, 1).every(Number.isFinite));
  assert.ok(flat.toWorld(10, 10).every(Number.isFinite));
});

test("fit_view_contains_the_school_example", () => {
  const view = fitView(registry.school.points, 1.6);
  for (const [x, y] of registry.school.points) {
    assert.ok(x > view.xmin && x < view.xmax && y > view.ymin && y < view.ymax);
  }
  close((view.xmax - view.xmin) / (view.ymax - view.ymin), 1.6, 1e-9);
});

// ── Gustina piksela platna ───────────────────────────────────────────────────
import { MAX_PIXEL_RATIO, pixelRatio } from "../js/render/transform.js";

test("pixel_ratio_is_capped_so_phone_canvases_stay_cheap", () => {
  assert.equal(MAX_PIXEL_RATIO, 2);
  assert.equal(pixelRatio(1), 1);
  assert.equal(pixelRatio(2), 2);
  assert.equal(pixelRatio(1.5), 1.5);
  assert.equal(pixelRatio(3), 2);
  assert.equal(pixelRatio(3.5), 2);
  assert.equal(pixelRatio(undefined), 1);
  assert.equal(pixelRatio(0), 1);
});
