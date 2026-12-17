// Račun grafikona: skale, podioci, putanje i čitanje podataka mjerenja.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  decadeTicks, exponentOf, formatTime, linearScale, linePath, logScale, machineLabel, niceCeil, RATIO_ROWS, ratioRange,
  seriesFor, spreadLabels,
} from "../js/sections/chart-math.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("logScale_is_linear_in_log10", () => {
  const y = logScale(1e-6, 100, 400, 0);
  near(y(1e-6), 400);
  near(y(100), 0);
  near(y(1e-2), 200);
});

test("linearScale_maps_ends_and_middle", () => {
  const x = linearScale(6, 22, 0, 500);
  near(x(6), 0);
  near(x(22), 500);
  near(x(14), 250);
  // Raspon širine nula ne daje NaN.
  near(linearScale(3, 3, 10, 20)(3), 10);
});

test("decadeTicks_covers_both_ends", () => {
  const ticks = decadeTicks(1e-6, 100);
  assert.equal(ticks.length, 9);
  near(ticks[0], 1e-6);
  near(ticks[8], 100);
});

test("formatTime_picks_unit", () => {
  assert.equal(formatTime(1e-6), "1 µs");
  assert.equal(formatTime(0.1), "100 ms");
  assert.equal(formatTime(10), "10 s");
  assert.equal(formatTime(55.21), "55,2 s");
  assert.equal(formatTime(0.0042), "4,2 ms");
});

test("linePath_joins_points", () => {
  assert.equal(linePath([[0, 0], [10, 5]]), "M0,0L10,5");
  assert.equal(linePath([]), "");
});

test("ratioRange_spans_the_last_four_ratio_rows", () => {
  // Redovi namjerno nisu po redu: uzimaju se četiri najveće veličine, kao u README-u.
  const growth = [
    { algo: "a", kind: "ratio", value: 2.2, n_from: 12, n_to: 13 },
    { algo: "a", kind: "ratio", value: 8.8, n_from: 8, n_to: 9 },
    { algo: "a", kind: "ratio", value: 2.1, n_from: 10, n_to: 11 },
    { algo: "a", kind: "ratio", value: 2.4, n_from: 9, n_to: 10 },
    { algo: "a", kind: "ratio", value: 2.3, n_from: 11, n_to: 12 },
    { algo: "a", kind: "exponent", value: 9 },
    { algo: "b", kind: "ratio", value: 7, n_from: 4, n_to: 5 },
  ];
  assert.equal(RATIO_ROWS, 4);
  assert.deepEqual(ratioRange(growth, "a"), { min: 2.1, max: 2.4, nFrom: 9, nTo: 12 });
  assert.deepEqual(ratioRange(growth, "b"), { min: 7, max: 7, nFrom: 4, nTo: 4 });
  assert.equal(ratioRange(growth, "c"), null);
});

test("exponentOf_is_null_without_row", () => {
  const growth = [{ algo: "a", kind: "exponent", value: 2.15 }];
  assert.equal(exponentOf(growth, "a"), 2.15);
  assert.equal(exponentOf(growth, "b"), null);
});

test("seriesFor_filters_and_sorts_by_x", () => {
  const rows = [
    { algo: "a", n: 10, t: 3 },
    { algo: "b", n: 1, t: 9 },
    { algo: "a", n: 4, t: 1 },
  ];
  assert.deepEqual(seriesFor(rows, "a", "n", "t"), [[4, 1], [10, 3]]);
});

test("niceCeil_rounds_up_to_step", () => {
  assert.equal(niceCeil(32.7, 10), 40);
  assert.equal(niceCeil(30, 10), 30);
  assert.equal(niceCeil(0, 10), 10);
});

test("spreadLabels_keeps_min_gap_and_order", () => {
  const out = spreadLabels([100, 101, 102, 50], 18, 0, 240);
  assert.equal(out.length, 4);
  const sorted = [...out].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i] - sorted[i - 1] >= 18 - 1e-9);
  assert.ok(out[0] < out[1] && out[1] < out[2]);
  for (const y of out) assert.ok(y >= 0 && y <= 240);
  // Oznake uz donju ivicu se guraju naviše, ne van polja.
  const low = spreadLabels([239, 240, 240], 18, 0, 240);
  assert.ok(Math.max(...low) <= 240 && Math.min(...low) >= 0);
});

test("real_benchmarks_have_all_series", () => {
  const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));
  const bench = read("benchmarks.json");
  const registry = read("registry.json");
  assert.equal(registry.algorithms.length, 9);
  for (const a of registry.algorithms) {
    assert.ok(seriesFor(bench.time, a.name, "n", "median_s").length > 1, a.name);
    if (a.exact) assert.notEqual(ratioRange(bench.growth, a.name), null, a.name);
    else assert.notEqual(exponentOf(bench.growth, a.name), null, a.name);
  }
});

test("machineLabel_reads_the_platform_string", () => {
  assert.equal(machineLabel("macOS-27.3-arm64-arm-64bit, arm64, 18 jezgara"), "Apple silicon, macOS 27.3");
  assert.equal(machineLabel("macOS-14.5-x86_64-i386-64bit, x86_64, 8 jezgara"), "macOS 14.5, x86_64");
  // Nepoznat oblik ostaje kakav jeste.
  assert.equal(machineLabel("Linux-6.8.0-x86_64-with-glibc2.39, x86_64, 16 jezgara"), "Linux-6.8.0-x86_64-with-glibc2.39, x86_64, 16 jezgara");
  assert.equal(machineLabel(undefined), "");
});

// ── Polje grafikona po širini ────────────────────────────────────────────────
import { plotFor } from "../js/sections/chart-math.js";

test("plot_keeps_the_design_geometry_without_a_width", () => {
  assert.deepEqual(plotFor("time"), { left: 58, top: 12, width: 820, height: 400, right: 24, bottom: 58, narrow: false, fitted: false });
  assert.deepEqual(plotFor("quality"), { left: 44, top: 12, width: 500, height: 240, right: 176, bottom: 46, narrow: false, fitted: false });
});

test("plot_is_drawn_one_to_one_on_small_screens_so_text_stays_readable", () => {
  const phone = plotFor("time", 358);
  assert.equal(phone.left + phone.width + phone.right, 358);
  assert.equal(phone.fitted, true);
  assert.equal(phone.narrow, true);
  assert.equal(phone.height, 300);
  const tablet = plotFor("time", 720);
  assert.equal(tablet.left + tablet.width + tablet.right, 720);
  assert.equal(tablet.narrow, false);
  // Uski grafikon odstupanja nema mjesta za natpise uz linije: legenda ide ispod.
  const quality = plotFor("quality", 358);
  assert.equal(quality.left + quality.width + quality.right, 358);
  assert.equal(quality.right, 12);
  assert.equal(quality.narrow, true);
  // Uz linije stoje ime i vrijednost: najduži par („MST 2-aproksimacija 30,3”) traži
  // 196 px od kraja polja, inače izlazi iz kolone stranice.
  assert.equal(plotFor("quality", 720).right, 200);
  assert.equal(plotFor("quality", 720).left + plotFor("quality", 720).width + plotFor("quality", 720).right, 720);
  assert.equal(plotFor("quality", 720).narrow, false);
});
