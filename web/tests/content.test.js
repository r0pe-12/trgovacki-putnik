// Pristup sadržaju „Svrha i primjena” nad stvarnim fajlom web/data/primjene.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { purposeFor, sourceHead, sourceNumber } from "../js/content.js";

const content = JSON.parse(
  readFileSync(new URL("../data/primjene.json", import.meta.url), "utf8"),
);

test("held_karp_has_three_named_structures", () => {
  const p = purposeFor(content, "held_karp");
  assert.deepEqual(
    p.structures.map((s) => s.id),
    ["bitmask_set", "dp_table", "distance_matrix"],
  );
  for (const s of p.structures) assert.ok(s.name.length > 0);
  assert.ok(p.purpose.length > 0 && p.use.length > 0);
  assert.ok(p.sources.length > 0);
  for (const s of p.sources) assert.ok(s.title.length > 0);
});

test("source_numbers_are_stable_and_start_at_one", () => {
  const numbers = content.sources.map((s) => sourceNumber(content, s.id));
  assert.deepEqual(
    numbers,
    content.sources.map((_, i) => i + 1),
  );
  assert.equal(sourceNumber(content, content.sources[0].id), 1);
  assert.equal(sourceNumber(content, "gfg-ds"), sourceNumber(content, "gfg-ds"));
  assert.throws(() => sourceNumber(content, "nema-ga"), /nepoznat izvor/);
});

test("every_algorithm_resolves", () => {
  for (const name of Object.keys(content.algorithms)) {
    const p = purposeFor(content, name);
    assert.ok(p.structures.length >= 1, name);
    assert.ok(p.sources.every((s) => sourceNumber(content, s.id) >= 1), name);
  }
});

test("unknown_algorithm_throws", () => {
  assert.throws(() => purposeFor(content, "bogo_sort"), /nepoznat algoritam/);
});

test("source_head_ends_with_exactly_one_period", () => {
  // Podatak o izdanju se ponekad završava datumom sa tačkom („3. 10. 2025.”).
  assert.equal(sourceHead({ authors: "A. B.", title: "Naslov", published: "Izdavač, 3. 10. 2025." }), "A. B., „Naslov”, Izdavač, 3. 10. 2025.");
  assert.equal(sourceHead({ authors: "A. B.", title: "Naslov", published: "Izdavač, 2010" }), "A. B., „Naslov”, Izdavač, 2010.");
  assert.equal(sourceHead({ authors: "", title: "Naslov", published: "" }), "„Naslov”.");
  for (const source of content.sources) assert.ok(!sourceHead(source).includes(".."), source.id);
});
