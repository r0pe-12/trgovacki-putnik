import assert from "node:assert/strict";
import { test } from "node:test";

import { SECTION_NAMES, activeSection, menuLabel } from "../js/nav.js";

test("active_section_is_the_last_one_above_the_reading_line", () => {
  const tops = [["uvod", -900], ["problem", -200], ["laboratorija", 300], ["trka", 1500]];
  assert.equal(activeSection(tops, 340), "laboratorija");
  assert.equal(activeSection(tops, 100), "problem");
  assert.equal(activeSection([["uvod", 50]], 10), null);
});

test("menu_label_shows_number_and_name_of_the_section_in_view", () => {
  assert.equal(SECTION_NAMES.length, 7);
  assert.deepEqual(menuLabel("laboratorija"), { no: "03", name: "Laboratorija" });
  assert.deepEqual(menuLabel("kraj"), { no: "07", name: "Kraj" });
  // Prije prve sekcije i za nepoznat id: uvod.
  assert.deepEqual(menuLabel(null), { no: "01", name: "Uvod" });
  assert.deepEqual(menuLabel("nema"), { no: "01", name: "Uvod" });
});

// ── Natpis prati i promjenu visine sekcija ───────────────────────────────────
import { initNav } from "../js/nav.js";

test("menu_label_is_recomputed_when_sections_get_their_content", () => {
  const saved = ["document", "window", "requestAnimationFrame", "ResizeObserver"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  // Prazne sekcije su niske, pa je pri učitavanju „Problem” iznad linije čitanja.
  const tops = { uvod: 0, problem: 240, laboratorija: 480 };
  const text = (value) => ({ textContent: value });
  const noEl = text("01");
  const nameEl = text("Uvod");
  const classes = () => ({ toggle() {}, contains: () => false });
  const toggle = { querySelector: (sel) => (sel === ".menu-no" ? noEl : nameEl), addEventListener() {}, setAttribute() {}, focus() {} };
  const menu = { addEventListener() {} };
  const header = { classList: classes(), querySelector: (sel) => (sel === ".menu-toggle" ? toggle : menu) };
  const sections = Object.keys(tops).map((id) => ({ id, getBoundingClientRect: () => ({ top: tops[id] }) }));
  const main = { tag: "main" };
  const frames = [];
  const observed = [];
  let onResize = null;
  globalThis.document = {
    querySelector: (sel) => (sel === ".site-header" ? header : sel === "main" ? main : null),
    querySelectorAll: (sel) => (sel.startsWith("main >") ? sections : []),
    addEventListener() {},
  };
  globalThis.window = { innerHeight: 844, addEventListener() {} };
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  globalThis.ResizeObserver = class {
    constructor(callback) {
      onResize = callback;
    }
    observe(el) {
      observed.push(el);
    }
  };
  try {
    initNav();
    assert.equal(nameEl.textContent, "Problem");
    // Sekcije dobiju sadržaj: stranica se nije pomjerila, ali je „Problem” sada daleko ispod.
    Object.assign(tops, { problem: 1054, laboratorija: 3300 });
    assert.deepEqual(observed, [main]);
    onResize();
    while (frames.length > 0) frames.shift()();
    assert.equal(nameEl.textContent, "Uvod");
    assert.equal(noEl.textContent, "01");
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
