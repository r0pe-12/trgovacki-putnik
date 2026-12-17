import assert from "node:assert/strict";
import { test } from "node:test";

import { LIMITS, resetDeviceFactor, setDeviceFactor } from "../js/limits.js";
import { algoNote, labelSide } from "../js/sections/map.js";

test("algo_note_names_kind_and_limit_from_limits", () => {
  const exact = { name: "held_karp", exact: true, randomized: false };
  // Granica se čita iz limits.js, a pominje se samo kad je manja od broja gradova na mapi.
  assert.equal(algoNote(exact, 20), `tačan, do ${LIMITS.held_karp.max} gradova`);
  assert.equal(algoNote(exact, LIMITS.held_karp.max), "tačan");
  assert.equal(algoNote({ name: "two_opt", exact: false, randomized: false }, 20), "približan");
  assert.equal(algoNote({ name: "ant_colony", exact: false, randomized: true }, 20), "približan, sa slučajnošću");
  assert.equal(algoNote({ name: "ant_colony", exact: false, randomized: true }, 500), `približan, sa slučajnošću, do ${LIMITS.ant_colony.max} gradova`);
});

test("algo_note_follows_the_device_limit", () => {
  setDeviceFactor(6);
  try {
    assert.equal(algoNote({ name: "held_karp", exact: true, randomized: false }, 20), "tačan, do 18 gradova");
  } finally {
    resetDeviceFactor();
  }
});

test("map_label_moves_to_the_side_where_it_fits", () => {
  const fit = (home, x, width, canvas = 360) => labelSide({ home, x, width, canvas });
  assert.equal(fit("right", 100, 80), "right");
  // Uz desnu ivicu naziv prelazi lijevo od tačke, a kad ni tamo ne stane, ispod nje.
  assert.equal(fit("right", 320, 80), "left");
  assert.equal(fit("left", 40, 80), "bottom");
  assert.equal(fit("right", 330, 340), "bottom");
  assert.equal(fit("top", 100, 80), "top");
  assert.equal(fit("left", 200, 80), "left");
});

// ── Nazivi na uskoj karti ────────────────────────────────────────────────────
import { placeMapLabels } from "../js/sections/map.js";

test("compact_map_labels_avoid_each_other_and_the_edges", () => {
  const canvas = { width: 360, height: 400 };
  const rect = (item, side) => {
    const { x, y, width: w, height: h } = item;
    if (side === "right") return [x + 10, y - h / 2, x + 10 + w, y + h / 2];
    if (side === "left") return [x - 10 - w, y - h / 2, x - 10, y + h / 2];
    if (side === "top") return [x - w / 2, y - 8 - h, x + w / 2, y - 8];
    return [x - w / 2, y + 8, x + w / 2, y + 8 + h];
  };
  const overlap = (a, b) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1]);
  // Tri primorska grada jedan uz drugi i jedan uz desnu ivicu.
  const items = [
    { x: 100, y: 200, width: 70, height: 15, home: "left" },
    { x: 112, y: 206, width: 40, height: 15, home: "right" },
    { x: 124, y: 212, width: 52, height: 15, home: "right" },
    { x: 340, y: 100, width: 60, height: 15, home: "right" },
  ];
  const sides = placeMapLabels(items, canvas);
  assert.equal(sides[0], "left"); // prvi dobija stranu iz dizajna
  assert.equal(sides[3], "left"); // desno bi izašao iz karte
  const boxes = items.map((item, i) => rect(item, sides[i]));
  for (let i = 0; i < boxes.length; i += 1) {
    assert.ok(boxes[i][0] >= 0 && boxes[i][2] <= canvas.width, `naziv ${i} izlazi iz karte`);
    for (let j = i + 1; j < boxes.length; j += 1) assert.ok(!overlap(boxes[i], boxes[j]), `nazivi ${i} i ${j} se preklapaju`);
  }
  // Usamljen grad zadržava stranu iz dizajna.
  assert.deepEqual(placeMapLabels([{ x: 180, y: 200, width: 60, height: 15, home: "top" }], canvas), ["top"]);
});

test("compact_map_labels_keep_off_the_graticule_labels", () => {
  const canvas = { width: 360, height: 400 };
  // Najzapadniji grad: naziv lijevo od tačke pao bi na oznaku paralele uz lijevu ivicu.
  const item = { x: 80, y: 200, width: 60, height: 15, home: "left" };
  assert.deepEqual(placeMapLabels([item], canvas), ["left"]);
  assert.deepEqual(placeMapLabels([item], canvas, [[10, 190, 52, 204]]), ["right"]);
});

import { isCompactMap } from "../js/sections/map.js";

test("map_is_compact_when_it_is_narrow_or_low", () => {
  assert.equal(isCompactMap(760, 730), false); // računar
  assert.equal(isCompactMap(600, 730), false); // 1280 px
  assert.equal(isCompactMap(556, 647), true);
  assert.equal(isCompactMap(330, 375), true); // telefon uspravno
  // Položen telefon: karta je široka, ali niska, pa je razmjera ista kao na uskoj.
  assert.equal(isCompactMap(607, 351), true);
});
