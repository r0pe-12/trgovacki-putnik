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
