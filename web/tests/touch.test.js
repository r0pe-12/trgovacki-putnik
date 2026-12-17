import assert from "node:assert/strict";
import { test } from "node:test";

import { TOUCH_TARGET, hitRadius, isCoarse, togglePick } from "../js/touch.js";

test("touch_gets_a_finger_sized_hit_radius", () => {
  assert.equal(TOUCH_TARGET, 44);
  // Miš zadržava poluprečnik koji sekcija zada.
  assert.equal(hitRadius("mouse", 10), 10);
  assert.equal(hitRadius(undefined, 12), 12);
  // Prst: polovina mete od 44 px, i kad je poluprečnik za miš manji.
  assert.equal(hitRadius("touch", 10), 22);
  assert.equal(hitRadius("touch", 12), 22);
  assert.equal(hitRadius("touch", 30), 30);
  assert.equal(hitRadius("pen", 10), 14);
  assert.equal(isCoarse("touch"), true);
  assert.equal(isCoarse("pen"), false);
  assert.equal(isCoarse("mouse"), false);
});

test("tap_on_a_city_pins_its_label_and_a_second_tap_releases_it", () => {
  assert.equal(togglePick(-1, 7), 7);
  assert.equal(togglePick(7, 7), -1);
  assert.equal(togglePick(7, 3), 3);
  assert.equal(togglePick(7, -1), -1);
});
