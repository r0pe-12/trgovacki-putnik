import assert from "node:assert/strict";
import { test } from "node:test";

import { LIMITS } from "../js/limits.js";
import { algoNote } from "../js/sections/map.js";

test("algo_note_names_kind_and_limit_from_limits", () => {
  const exact = { name: "held_karp", exact: true, randomized: false };
  // Granica se čita iz limits.js, a pominje se samo kad je manja od broja gradova na mapi.
  assert.equal(algoNote(exact, 20), `tačan, do ${LIMITS.held_karp.max} gradova`);
  assert.equal(algoNote(exact, LIMITS.held_karp.max), "tačan");
  assert.equal(algoNote({ name: "two_opt", exact: false, randomized: false }, 20), "približan");
  assert.equal(algoNote({ name: "ant_colony", exact: false, randomized: true }, 20), "približan, sa slučajnošću");
  assert.equal(algoNote({ name: "ant_colony", exact: false, randomized: true }, 500), `približan, sa slučajnošću, do ${LIMITS.ant_colony.max} gradova`);
});
