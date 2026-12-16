// Oznake gradova i značke na platnu: gdje stoje da ne prekriju gradove.
import assert from "node:assert/strict";
import { test } from "node:test";

import { WORLD_VIEW, clusterLayout, randomLayout } from "../js/layouts.js";
import {
  badgeSize,
  obstacles,
  overlapArea,
  placeBadge,
  placeLabels,
} from "../js/render/labels.js";
import { makeTransform } from "../js/render/transform.js";

const texts = (n) => Array.from({ length: n }, (_, i) => String(i));
const dot = ([x, y], r = 5) => [x - r, y - r, x + r, y + r];
const centred = ([x, y], [w, h]) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];

test("label_of_a_lone_city_stays_up_and_to_the_right", () => {
  const [label] = placeLabels([[100, 100]], ["7"]);
  assert.equal(label.x, 110);
  assert.equal(label.y, 92);
  assert.equal(label.align, "left");
  assert.ok(label.box[0] >= 110 && label.box[3] <= 100);
});

test("label_moves_when_its_usual_place_covers_another_city", () => {
  // Drugi grad je tačno tamo gdje bi stajala oznaka prvog.
  const screens = [[100, 100], [116, 90]];
  const labels = placeLabels(screens, ["0", "1"]);
  for (const label of labels) {
    for (const city of screens) assert.equal(overlapArea(label.box, dot(city)), 0);
  }
  assert.equal(overlapArea(labels[0].box, labels[1].box), 0);
  assert.notDeepEqual([labels[0].x, labels[0].y], [110, 92]);
});

test("labels_of_generated_layouts_do_not_cover_cities_or_each_other", () => {
  const { toScreen } = makeTransform(WORLD_VIEW, 848, 540, 28);
  const layouts = [randomLayout(24, 1), randomLayout(24, 2), randomLayout(24, 3), clusterLayout(30, 1)];
  for (const points of layouts) {
    const screens = points.map(([x, y]) => toScreen(x, y));
    const labels = placeLabels(screens, texts(points.length));
    let covered = 0;
    labels.forEach((label, i) => {
      screens.forEach((city, j) => {
        if (i !== j && overlapArea(label.box, dot(city)) > 0) covered += 1;
      });
      for (let j = 0; j < i; j += 1) if (overlapArea(label.box, labels[j].box) > 0) covered += 1;
    });
    // U gustom klasteru ponekad nema slobodnog mjesta; to smije biti izuzetak.
    assert.ok(covered <= 1, `prekrivenih: ${covered}`);
  }
});

test("obstacles_cover_every_city_and_its_label", () => {
  const screens = [[100, 100], [300, 200]];
  const rects = obstacles(screens, ["A", "B"], { big: true });
  assert.equal(rects.length, 4);
  for (const city of screens) assert.ok(rects.some((rect) => overlapArea(rect, dot(city, 1)) > 0));
});

test("badge_stays_where_asked_when_nothing_is_in_the_way", () => {
  const size = badgeSize("preko B: 13,02");
  assert.deepEqual(size, [Math.ceil(14 * 7.8) + 18, 26]);
  assert.deepEqual(placeBadge([200, 200], size, [], [8, 8, 460, 532]), [200, 200]);
});

test("badge_moves_off_cities_and_labels_and_stays_on_the_canvas", () => {
  const screens = [[200, 200], [230, 210], [190, 236]];
  const avoid = obstacles(screens, ["A", "B", "C"], { big: true });
  const size = badgeSize("A B E C = 10,45");
  const bounds = [8, 40, 460, 500];
  const at = placeBadge([205, 205], size, avoid, bounds);
  const rect = centred(at, size);
  for (const other of avoid) assert.equal(overlapArea(rect, other), 0);
  assert.ok(rect[0] >= bounds[0] && rect[1] >= bounds[1] && rect[2] <= bounds[2] && rect[3] <= bounds[3]);
  // Ne bježi dalje nego što mora.
  assert.ok(Math.hypot(at[0] - 205, at[1] - 205) < 140);
  // Uz ivicu platna ostaje unutra.
  const edge = placeBadge([455, 495], size, [], bounds);
  const inside = centred(edge, size);
  assert.ok(inside[2] <= bounds[2] && inside[3] <= bounds[3]);
});
