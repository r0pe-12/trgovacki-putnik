// Tabela stanja Held-Karpa iznad granice pune tabele: prozor koji prati računanje.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { formatInt, formatNum } from "../js/format.js";
import { LIMITS } from "../js/limits.js";
import { euclid } from "../js/render/algos/common.js";
import {
  WINDOW_ROWS,
  rankOf,
  rowsInLevel,
  setLabel,
  subsetAt,
  tableWindow,
} from "../js/render/algos/hk-window.js";
import { moduleFor } from "../js/render/algos/index.js";
import { circleLayout } from "../js/layouts.js";
import { createFakeDom } from "./helpers/fake-dom.js";
import { createFakeStage } from "./helpers/fake-stage.js";

const module = moduleFor("held_karp");
const load = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/steps/${name}.json`, import.meta.url), "utf8"));

function ctxOf(points, labels, compact = false) {
  return {
    n: points.length, points, labels, metric: "euclid", params: {}, compact,
    initialOrder: null, dist: euclid(points),
  };
}
const fixtureCtx = (fixture) => ctxOf(fixture.points, fixture.labels);
const bits = (mask) => mask.toString(2).replace(/0/g, "").length;
const numeric = (text) => /^\d/.test(text);

// Stanje za 19 gradova i nekoliko uzorkovanih koraka, bez Pythona.
function nineteen() {
  const n = 19;
  const points = circleLayout(n);
  const state = module.init(ctxOf(points, points.map((_, i) => String(i))));
  const subset = (states, mask, end, cost) => ({
    type: "subset", line: states <= n - 1 ? "L1" : "L5", work: states * 2, states, mask, end, cost,
  });
  return { n, state, subset };
}

test("table_is_shown_for_every_size_up_to_the_limit", () => {
  for (let n = 4; n <= LIMITS.held_karp.max; n += 1) {
    assert.equal(module.hasTable({ n, compact: false }), true, `n = ${n}`);
    assert.equal(module.hasTable({ n, compact: true }), false, `sažeti panel, n = ${n}`);
  }
  assert.equal(module.hasTable({ n: 3, compact: false }), false);
});

test("subsets_rank_in_the_order_the_algorithm_visits_them", () => {
  const n = 8;
  for (let size = 1; size < n; size += 1) {
    const count = rowsInLevel(n, size);
    let previous = null;
    for (let rank = 0; rank < count; rank += 1) {
      const mask = subsetAt(rank, n, size);
      assert.equal(mask & 1, 1, "grad 0 je u svakom podskupu");
      assert.equal(bits(mask), size + 1);
      assert.equal(rankOf(mask, n), rank);
      // Leksikografski redosljed kombinacija: obrnuti bitovi rastu.
      const key = [...mask.toString(2).padStart(n, "0")].reverse().join("");
      if (previous !== null) assert.ok(key < previous, `${size}/${rank}`);
      previous = key;
    }
  }
  assert.equal(rowsInLevel(19, 9), 48620);
  // Redosljed iz samih koraka: u uzorku r8 stižu sva stanja.
  const fixture = load("held_karp.r8");
  let last = { size: 0, rank: -1 };
  for (const step of fixture.steps.filter((s) => s.type === "subset")) {
    const size = bits(step.mask) - 1;
    const rank = rankOf(step.mask, 8);
    if (size === last.size) assert.ok(rank >= last.rank);
    else assert.equal(rank, 0);
    last = { size, rank };
  }
});

test("subset_is_written_as_a_set_not_a_mask", () => {
  const labels = Array.from({ length: 19 }, (_, i) => String(i));
  assert.equal(setLabel(labels, 0b11011, 19), "{0,1,3,4}");
  assert.equal(setLabel(labels, 0b10111111, 19), "{0–5,7}");
  assert.equal(setLabel(labels, 0b1011, 19), "{0,1,3}");
  assert.equal(setLabel(labels, (1 << 19) - 1, 19), "{0–18}");
  assert.equal(setLabel(["A", "B", "C", "D", "E", "F", "G", "H"], 0b10010111, 8), "{A–C,E,H}");
});

test("window_follows_the_state_being_solved_when_every_state_arrives", () => {
  const fixture = load("held_karp.r8");
  const n = 8;
  const state = module.init(fixtureCtx(fixture));
  const arrived = new Map();
  let start = 0;
  let moves = 0;
  let subsets = 0;
  for (const step of fixture.steps) {
    module.apply(state, step);
    if (step.type !== "subset") continue;
    subsets += 1;
    arrived.set(step.mask * n + step.end, formatNum(step.cost, 2));
    const view = tableWindow(state, { start });
    if (view.start !== start) moves += 1;
    start = view.start;
    const size = bits(step.mask) - 1;
    assert.equal(view.sampled, false);
    assert.equal(view.rows.length, WINDOW_ROWS);
    assert.equal(view.level, `${size} od 7`);
    assert.equal(view.count, `${formatInt(step.states)} / 448`);
    const [row, col] = view.active;
    assert.equal(view.rows[row].mask, step.mask);
    assert.equal(col, step.end - 1);
    assert.equal(view.rows[row].cells[col], formatNum(step.cost, 2));
    assert.equal(view.rows[row].label, setLabel(fixture.labels, step.mask, n));
    const shown = view.rows.filter(Boolean);
    assert.equal(shown.length, Math.min(WINDOW_ROWS, rowsInLevel(n, size)));
    for (const item of shown) {
      assert.equal(bits(item.mask), size + 1, "red druge veličine podskupa");
      assert.equal(item.cells.length, n - 1);
      item.cells.forEach((text, c) => {
        const j = c + 1;
        if (!(item.mask & (1 << j))) assert.equal(text, "");
        else assert.equal(text, arrived.get(item.mask * n + j) ?? "·");
      });
    }
    // Redovi su uzastopni podskupovi iste veličine.
    shown.forEach((item, i) => assert.equal(rankOf(item.mask, n), view.start + i));
    // Red iz kog se čita: podskup bez krajnjeg grada, sa izabranim i odbačenim.
    if (size >= 2) {
      const from = step.mask ^ (1 << step.end);
      assert.equal(view.source.mask, from);
      assert.equal(view.source.cells[view.source.chosen], arrived.get(from * n + view.source.chosen + 1));
      assert.equal(view.source.rejected.length, size - 2);
      assert.ok(!view.source.rejected.includes(view.source.chosen));
    } else {
      assert.equal(view.source, null);
    }
  }
  assert.equal(subsets, 448);
  // Prozor se pomjera rijetko, ne pri svakom stanju.
  assert.ok(moves < subsets / 8, `pomjeranja: ${moves}`);
});

test("sampled_window_shows_only_states_that_arrived", () => {
  const fixture = load("held_karp.r12");
  const n = 12;
  const state = module.init(fixtureCtx(fixture));
  const costs = new Map();
  let start = 0;
  let checked = 0;
  for (const step of fixture.steps) {
    module.apply(state, step);
    if (step.type === "subset") costs.set(step.mask * n + step.end, formatNum(step.cost, 2));
    if (step.type !== "subset" && step.type !== "level") continue;
    const view = tableWindow(state, { start });
    start = view.start;
    // Broj riješenih stanja je kumulativno polje koraka, ne broj pristiglih koraka.
    assert.equal(view.count, `${formatInt(step.states)} / ${formatInt(11264)}`);
    if (step.type !== "subset" || step.states === 1) continue;
    checked += 1;
    assert.equal(view.sampled, true);
    assert.equal(view.source, null, "prethodna stanja nisu stigla");
    const [row, col] = view.active;
    assert.equal(view.rows[row].mask, step.mask);
    assert.equal(view.rows[row].cells[col], formatNum(step.cost, 2));
    for (const item of view.rows.filter(Boolean)) {
      assert.equal(bits(item.mask), bits(step.mask));
      item.cells.forEach((text, c) => {
        if (numeric(text)) assert.equal(text, costs.get(item.mask * n + c + 1), "izmišljena vrijednost");
      });
      assert.ok(item.cells.some(numeric), "red bez ijednog pristiglog stanja");
    }
  }
  assert.ok(checked > 20);
  assert.ok(costs.size < 100, "uzorak r12 treba da bude uzorkovan");
  assert.equal(state.table.size, costs.size);
});

test("reconstruction_marks_the_cells_the_route_goes_through", () => {
  for (const name of ["held_karp.r8", "held_karp.school"]) {
    const fixture = load(name);
    const n = fixture.points.length;
    const state = module.init(fixtureCtx(fixture));
    let start = 0;
    let seen = 0;
    for (const step of fixture.steps) {
      module.apply(state, step);
      if (step.type !== "reconstruct" && step.type !== "done") continue;
      const view = tableWindow(state, { start });
      start = view.start;
      const onRoute = step.type === "done" ? n - 1 : step.path.filter((city) => city !== 0).length;
      assert.equal(view.route.length, onRoute);
      let size = n;
      for (const [row, col] of view.route) {
        const item = view.rows[row];
        assert.ok(item.mask & (1 << (col + 1)));
        assert.ok(bits(item.mask) < size + 1, "podskupovi se smanjuju niz rutu");
        size = bits(item.mask) - 1;
        assert.ok(numeric(item.cells[col]), "stanje na ruti nema vrijednost");
      }
      if (step.type === "reconstruct" && step.path[0] !== 0) {
        const [row, col] = view.active;
        assert.equal(col, step.path[0] - 1);
        assert.deepEqual(view.route.at(-1), [row, col]);
      } else {
        assert.equal(view.active, null);
      }
      seen += 1;
    }
    assert.equal(seen, n + 1);
  }
});

test("canvas_draws_the_best_path_only_from_states_that_arrived", () => {
  // Uzorak: prethodnik se ne zna, pa se ne crta put kroz podskup.
  const sampled = load("held_karp.r12");
  const state = module.init(fixtureCtx(sampled));
  for (const step of sampled.steps) {
    module.apply(state, step);
    if (step.type !== "subset" || step.states === 1) continue;
    const stage = createFakeStage({ width: 468 });
    module.draw(stage, state, { t: 1, instant: true });
    assert.ok(!stage.calls.some(([name]) => name === "route"), "put kroz podskup bez prethodnika");
    assert.ok(stage.calls.some(([name]) => name === "cities"));
  }
  // Sva stanja: put se crta kao u punoj tabeli.
  const full = load("held_karp.r8");
  const state8 = module.init(fixtureCtx(full));
  let routes = 0;
  for (const step of full.steps) {
    module.apply(state8, step);
    if (step.type !== "subset") continue;
    const stage = createFakeStage({ width: 468 });
    module.draw(stage, state8, { t: 1, instant: true });
    const route = stage.calls.find(([name]) => name === "route");
    assert.ok(route, "nema puta kroz podskup");
    assert.equal(route[1].at(-1), step.end);
    assert.equal(route[1][0], 0);
    routes += 1;
    // Traka napretka je uz tabelu, ne na platnu.
    assert.ok(!stage.calls.some(([name, , text]) => name === "badge" && String(text).startsWith("riješeno")));
  }
  assert.equal(routes, 448);
});

test("long_candidate_lists_are_summarised_in_the_step_text", () => {
  const fixture = load("held_karp.r8");
  const state = module.init(fixtureCtx(fixture));
  for (const step of fixture.steps) {
    module.apply(state, step);
    const text = module.describe(state, step);
    assert.ok(text.detail.length < 330, `${text.detail.length}: ${text.detail}`);
    assert.ok(!/undefined|NaN|null/.test(text.title + text.detail));
  }
});

test("window_view_keeps_a_small_fixed_set_of_nodes", () => {
  const dom = createFakeDom();
  globalThis.document = dom.document;
  try {
    const { n, state, subset } = nineteen();
    const root = dom.element("div");
    module.aside.mount(root, state);
    const created = dom.counts.created;
    assert.ok(created < 420, `čvorova: ${created}`);
    assert.equal(root.byTag("tr").length, WINDOW_ROWS + 2, "zaglavlje, red iz kog se čita i prozor");
    assert.equal(root.byClass("hk-level").length, n - 1);

    // Uzorak: stiže svako 59. stanje.
    const steps = [
      { type: "level", line: "L1", work: 0, states: 0, size: 1 },
      subset(1, 0b11, 1, 0.5),
      { type: "level", line: "L2", work: 18, states: 18, size: 2 },
      subset(60, 0b1000000000000000101, 2, 1.25),
      subset(119, 0b100000000000001001, 17, 1.5),
      subset(178, 0b10000000000010001, 4, 0.75),
    ];
    const writes = [];
    for (const step of steps) {
      module.apply(state, step);
      const before = dom.counts.writes;
      module.aside.update(root, state);
      writes.push(dom.counts.writes - before);
    }
    assert.equal(dom.counts.created, created, "update ne pravi čvorove");
    // Novo stanje u istom prozoru: jedna ćelija, isticanje, brojači i traka.
    assert.ok(writes.at(-1) <= 40, `upisa: ${writes.at(-1)}`);
    assert.ok(writes.at(-2) <= 40, `upisa: ${writes.at(-2)}`);

    const active = root.byTag("td").filter((cell) => cell.classList.contains("is-active"));
    assert.equal(active.length, 1);
    assert.equal(active[0].textContent, "0,75");
    const labels = root.byClass("hk-set").map((cell) => cell.textContent);
    assert.ok(labels.includes("{0,4,16}"), labels.join(" "));
    assert.ok(!labels.includes("{0,1}"), "red prethodne veličine podskupa");
    assert.ok(root.textContent.includes(`178 / ${formatInt(18 * 2 ** 17)}`));
    assert.ok(root.textContent.includes("2 od 18"));

    // Isti korak ponovo: ništa se ne upisuje.
    const before = dom.counts.writes;
    module.aside.update(root, state);
    assert.equal(dom.counts.writes, before);
  } finally {
    delete globalThis.document;
  }
});

test("full_table_stays_for_small_inputs", () => {
  const dom = createFakeDom();
  globalThis.document = dom.document;
  try {
    const fixture = load("held_karp.school");
    const state = module.init(fixtureCtx(fixture));
    const root = dom.element("div");
    module.aside.mount(root, state);
    assert.equal(root.byTag("tr").length, 1 + 15, "zaglavlje i svih 15 podskupova");
    for (const step of fixture.steps) {
      module.apply(state, step);
      module.aside.update(root, state);
      if (step.type === "subset") assert.ok(root.textContent.includes(`${step.states} / 32`));
    }
    // Poslije rekonstrukcije ostaju istaknuta četiri stanja na ruti.
    assert.equal(root.byTag("td").filter((cell) => cell.classList.contains("is-chosen")).length, 4);
  } finally {
    delete globalThis.document;
  }
});
