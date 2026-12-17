import assert from "node:assert/strict";
import { test } from "node:test";

import {
  digitCount, formatDuration, formatInt, formatLength, formatMs, formatNum, formatPercent,
  plural, routeCount,
} from "../js/format.js";

const NBSP = " ";
const MINUS = "−";

test("formatInt groups thousands with a no-break space", () => {
  assert.equal(formatInt(3113510400n), `3${NBSP}113${NBSP}510${NBSP}400`);
  assert.equal(formatInt(3113510400), `3${NBSP}113${NBSP}510${NBSP}400`);
  assert.equal(formatInt(0), "0");
  assert.equal(formatInt(999), "999");
  assert.equal(formatInt(1000), `1${NBSP}000`);
  assert.equal(formatInt(-12345), `${MINUS}12${NBSP}345`);
  assert.equal(formatInt(-12345n), `${MINUS}12${NBSP}345`);
  assert.equal(formatInt(1.2e20), `120${NBSP}000${NBSP}000${NBSP}000${NBSP}000${NBSP}000${NBSP}000`);
  assert.equal(formatInt(41.6), "42");
});

test("formatNum uses a decimal comma and a real minus", () => {
  assert.equal(formatNum(5.1094, 3), "5,109");
  assert.equal(formatNum(-0.026, 3), `${MINUS}0,026`);
  assert.equal(formatNum(-0.0001, 3), "0,000");
  assert.equal(formatNum(12345.678, 1), `12${NBSP}345,7`);
  assert.equal(formatNum(7, 0), "7");
});

test("formatLength picks decimals by size and metric", () => {
  assert.equal(formatLength(5.1094, "euclid"), "5,109");
  assert.equal(formatLength(20.5816, "euclid"), "20,58");
  assert.equal(formatLength(104.26, "euclid"), "104,3");
  assert.equal(formatLength(424.03, "haversine"), "424,0 km");
  assert.equal(formatLength(1424.03, "haversine"), `1${NBSP}424,0 km`);
});

test("formatPercent", () => {
  // Razmak ispred znaka % se ne lomi: broj i znak ostaju u istom redu.
  assert.equal(formatPercent(5.34, 1, { sign: true }), "+5,3\u00a0%");
  assert.equal(formatPercent(5.34), "5,3\u00a0%");
  assert.equal(formatPercent(-2.5, 1, { sign: true }), `${MINUS}2,5\u00a0%`);
  assert.equal(formatPercent(0, 1, { sign: true }), "0,0\u00a0%");
  assert.equal(formatPercent(12, 0), "12\u00a0%");
});

test("formatMs", () => {
  assert.equal(formatMs(0.0184), "0,018 ms");
  assert.equal(formatMs(16.5271), "16,527 ms");
  assert.equal(formatMs(2220), "2,22 s");
  assert.equal(formatMs(1000), "1,00 s");
});

test("routeCount and digitCount", () => {
  assert.equal(routeCount(5), 12n);
  assert.equal(routeCount(12), 19958400n);
  assert.equal(routeCount(14), 3113510400n);
  assert.equal(routeCount(20), 60822550204416000n);
  assert.equal(routeCount(3), 1n);
  assert.equal(routeCount(0), 1n);
  assert.equal(routeCount(4), 3n);
  assert.equal(digitCount(routeCount(20)), 17);
  assert.equal(digitCount(7n), 1);
});

test("plural", () => {
  const forms = [1, 2, 5, 11, 14, 21, 24].map((n) => plural(n, "grad", "grada", "gradova"));
  assert.deepEqual(forms, ["grad", "grada", "gradova", "gradova", "gradova", "grad", "grada"]);
  assert.equal(plural(0, "grad", "grada", "gradova"), "gradova");
  assert.equal(plural(112, "grad", "grada", "gradova"), "gradova");
  assert.equal(plural(3113510400n, "ruta", "rute", "ruta"), "ruta");
  assert.equal(plural(22n, "ruta", "rute", "ruta"), "rute");
});

test("formatDuration", () => {
  assert.equal(formatDuration(0.4), "manje od sekunde");
  assert.equal(formatDuration(1), "oko 1 sekunde");
  assert.equal(formatDuration(19.96), "oko 20 sekundi");
  assert.equal(formatDuration(1594), "oko 27 minuta");
  assert.equal(formatDuration(3 * 3600), "oko 3 sata");
  assert.equal(formatDuration(12 * 86400), "oko 12 dana");
  assert.equal(formatDuration(6.08e10), `oko 1${NBSP}900 godina`);
  assert.equal(formatDuration(3600 * 24 * 365.25 * 2), "oko 2 godine");
});

test("huge_durations_are_capped_in_words_instead_of_printing_noise_digits", () => {
  const year = 365.25 * 86400;
  assert.equal(formatDuration(3.5e8 * year), `oko 350${NBSP}000${NBSP}000 godina`);
  assert.equal(formatDuration(9.9e11 * year), `oko 990${NBSP}000${NBSP}000${NBSP}000 godina`);
  // Od hiljadu milijardi godina broj više ništa ne govori, a cifre bi bile šum računanja.
  assert.equal(formatDuration(1e12 * year), "duže od hiljadu milijardi godina");
  assert.equal(formatDuration(1.1e75 * year), "duže od hiljadu milijardi godina");
  assert.equal(formatDuration(1.7e300 * year), "duže od hiljadu milijardi godina");
});
