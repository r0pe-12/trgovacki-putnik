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
  revealColumn,
  rowsInLevel,
  setLabel,
  subsetAt,
  tableWindow,
} from "../js/render/algos/hk-window.js";
import { stateList } from "../js/render/algos/hk-list.js";
import { moduleFor } from "../js/render/algos/index.js";
import { badgeSize, obstacles, overlapArea } from "../js/render/labels.js";
import { fitView, makeTransform } from "../js/render/transform.js";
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

test("sampled_run_lists_only_states_that_arrived", () => {
  const fixture = load("held_karp.r12");
  const n = 12;
  const state = module.init(fixtureCtx(fixture));
  const costs = new Map();
  let start = 0;
  let checked = 0;
  for (const step of fixture.steps) {
    module.apply(state, step);
    if (step.type === "subset") costs.set(`${setLabel(fixture.labels, step.mask, n)}|${step.end}`, formatNum(step.cost, 2));
    if (step.type !== "subset" && step.type !== "level") continue;
    const view = stateList(state, { rows: 12, start });
    start = view.start;
    // Broj riješenih stanja je kumulativno polje koraka, ne broj pristiglih koraka.
    assert.equal(view.count, `${formatInt(step.states)} / ${formatInt(11264)}`);
    assert.equal(view.rows.length, 12);
    if (step.type !== "subset" || step.states === 1) continue;
    checked += 1;
    assert.equal(state.sampled, true);
    // Aktivni red je stanje koje je upravo stiglo: podskup, krajnji grad i cijena.
    const active = view.rows[view.active];
    assert.equal(active.label, setLabel(fixture.labels, step.mask, n));
    assert.equal(active.end, fixture.labels[step.end]);
    assert.equal(active.cost, formatNum(step.cost, 2));
    assert.deepEqual(Object.keys(active).sort(), ["cost", "end", "label", "mask"]);
    const shown = view.rows.filter(Boolean);
    for (const row of shown) {
      assert.equal(bits(row.mask), bits(step.mask), "red druge veličine podskupa");
      assert.equal(row.cost, costs.get(`${row.label}|${fixture.labels.indexOf(row.end)}`), "izmišljena vrijednost");
    }
    // Pristigla stanja idu redom, bez praznina; prazni redovi su samo na kraju.
    const firstEmpty = view.rows.indexOf(null);
    if (firstEmpty >= 0) assert.ok(view.rows.slice(firstEmpty).every((row) => row === null));
    assert.equal(view.active, shown.length - 1);
  }
  assert.ok(checked > 20);
  assert.ok(costs.size < 100, "uzorak r12 treba da bude uzorkovan");
  assert.equal(state.table.size, costs.size);
});

test("sampled_reconstruction_lists_the_states_on_the_route_with_their_costs", () => {
  const fixture = load("held_karp.r12");
  const n = 12;
  const state = module.init(fixtureCtx(fixture));
  const dist = euclid(fixture.points);
  let seen = 0;
  let start = 0;
  for (const step of fixture.steps) {
    module.apply(state, step);
    if (step.type !== "reconstruct" && step.type !== "done") continue;
    const view = stateList(state, { rows: 16, start });
    start = view.start;
    assert.equal(view.phase, "route");
    const onRoute = step.type === "done" ? n - 1 : step.path.filter((city) => city !== 0).length;
    assert.equal(view.rows.filter(Boolean).length, onRoute);
    assert.equal(view.route.length, onRoute);
    let size = n + 1;
    for (const row of view.rows.filter(Boolean)) {
      assert.ok(bits(row.mask) < size, "podskupovi se smanjuju niz rutu");
      size = bits(row.mask);
    }
    const complete = step.type === "done" || step.path[0] === 0;
    if (complete) {
      // Kad je ruta poznata, cijena svakog stanja na njoj je dužina puta do tog grada.
      const path = state.recon.path;
      for (const row of view.rows.filter(Boolean)) {
        const at = path.findIndex((city) => fixture.labels[city] === row.end);
        let length = 0;
        for (let i = 1; i <= at; i += 1) length += dist(path[i - 1], path[i]);
        assert.equal(row.cost, formatNum(length, 2));
      }
      assert.equal(view.active, null);
    } else {
      assert.equal(view.rows[view.active].end, fixture.labels[step.path[0]]);
      // Cijena stanja koje nije bilo u uzorku se ne izmišlja: stoji tačka.
      for (const row of view.rows.filter(Boolean)) assert.match(row.cost, /^(·|\d+,\d\d)$/);
    }
    seen += 1;
  }
  // U uzorku r12 ne stižu svi koraci rekonstrukcije; posljednji je done.
  assert.ok(seen >= 5, `koraka: ${seen}`);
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

test("sampled_view_is_a_three_column_list_with_a_fixed_set_of_nodes", () => {
  const dom = createFakeDom();
  globalThis.document = dom.document;
  try {
    const { n, state, subset } = nineteen();
    const root = dom.element("div");
    module.aside.mount(root, state);
    const created = dom.counts.created;
    assert.ok(created < 160, `čvorova: ${created}`);
    assert.equal(root.byClass("hk-list").length, 1);
    // Tri kolone: podskup, krajnji grad, cijena; nema kolona po krajnjem gradu.
    const head = root.byTag("thead")[0].byTag("th").map((cell) => cell.textContent);
    assert.deepEqual(head, ["Podskup S", "kraj j", "C[S, j]"]);
    assert.equal(root.byTag("tr").length, WINDOW_ROWS + 1, "zaglavlje i redovi liste");
    for (const row of root.byTag("tbody")[0].byTag("tr")) assert.equal(row.children.length, 3);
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
    // Novo stanje: jedan red, isticanje, brojači i traka.
    assert.ok(writes.at(-1) <= 24, `upisa: ${writes.at(-1)}`);
    assert.ok(writes.at(-2) <= 24, `upisa: ${writes.at(-2)}`);

    const active = root.byTag("tr").filter((row) => row.classList.contains("is-active"));
    assert.equal(active.length, 1);
    assert.deepEqual(active[0].children.map((cell) => cell.textContent), ["{0,4,16}", "4", "0,75"]);
    const labels = root.byClass("hk-set").map((cell) => cell.textContent);
    assert.ok(labels.includes("{0,2,18}") && labels.includes("{0,3,17}"), labels.join(" "));
    assert.ok(!labels.includes("{0,1}"), "red prethodne veličine podskupa");
    assert.ok(root.textContent.includes(`178 / ${formatInt(18 * 2 ** 17)}`));
    assert.ok(root.textContent.includes("2 od 18"));
    assert.ok(root.textContent.includes("uzorak"), "napomena da stiže uzorak");

    // Isti korak ponovo: ništa se ne upisuje.
    const before = dom.counts.writes;
    module.aside.update(root, state);
    assert.equal(dom.counts.writes, before);
  } finally {
    delete globalThis.document;
  }
});

test("table_with_a_column_per_end_city_stays_while_every_state_arrives", () => {
  const dom = createFakeDom();
  globalThis.document = dom.document;
  try {
    // 13 gradova: 24 576 stanja staje u budžet koraka, pa stižu sva.
    const points = circleLayout(13);
    const state = module.init(ctxOf(points, points.map((_, i) => String(i))));
    const root = dom.element("div");
    module.aside.mount(root, state);
    assert.equal(root.byClass("hk-list").length, 0);
    assert.equal(root.byTag("thead")[0].byTag("th").length, 13, "podskup i 12 krajnjih gradova");
    assert.equal(root.byTag("tr").length, WINDOW_ROWS + 2, "zaglavlje, red iz kog se čita i prozor");
    // I prozor od 8 gradova iz uzorka koraka ostaje tabela.
    const fixture = load("held_karp.r8");
    const state8 = module.init(fixtureCtx(fixture));
    const root8 = dom.element("div");
    module.aside.mount(root8, state8);
    for (const step of fixture.steps.slice(0, 40)) {
      module.apply(state8, step);
      module.aside.update(root8, state8);
    }
    assert.equal(root8.byClass("hk-list").length, 0);
    assert.equal(root8.byTag("thead")[0].byTag("th").length, 8);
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

// ── Legenda platna ───────────────────────────────────────────────────────────
const styles = (state) => module.legendFor(state).map((item) => item.style);

test("canvas_legend_matches_what_is_drawn", () => {
  // Sva stanja stižu: put kroz podskup i odbačeni kandidati.
  const full = load("held_karp.r8");
  const state = module.init(fixtureCtx(full));
  assert.deepEqual(styles(state), ["accent-thick", "muted-dashed"]);
  let phases = 0;
  for (const step of full.steps) {
    module.apply(state, step);
    if (step.type === "subset") assert.deepEqual(styles(state), ["accent-thick", "muted-dashed"]);
    if (step.type === "reconstruct") {
      assert.deepEqual(styles(state), ["accent", "accent-thick"]);
      phases += 1;
    }
  }
  assert.ok(phases > 0);
  assert.deepEqual(styles(state), ["route-final"]);
  assert.equal(module.legendFor(state)[0].label, "Najkraća ruta");

  // Uzorak: put i kandidati se ne crtaju, samo gradovi podskupa.
  const sampled = load("held_karp.r12");
  const state12 = module.init(fixtureCtx(sampled));
  let checked = 0;
  for (const step of sampled.steps) {
    module.apply(state12, step);
    if (step.type !== "subset" || step.states === 1) continue;
    const stage = createFakeStage({ width: 468 });
    module.draw(stage, state12, { t: 1, instant: true });
    const drawn = new Set(
      stage.calls
        .filter(([name, items]) => (name === "route" || name === "edges") && items.length > 0)
        .map((call) => call[2]),
    );
    const legend = styles(state12);
    // Samo početna stanja (jedan grad pored polaznog) imaju put: granu iz grada 0.
    assert.deepEqual(legend, bits(step.mask) === 2 ? ["accent-thick", "ring"] : ["ring"], "legenda uzorka");
    for (const style of drawn) assert.ok(legend.includes(style), `crta se ${style}, a nije u legendi`);
    checked += 1;
  }
  assert.ok(checked > 20);
  // 14 i više gradova: uzorak se zna unaprijed, i prije prvog koraka.
  const { state: state19 } = nineteen();
  assert.equal(state19.sampled, true);
  assert.deepEqual(styles(state19), ["accent-thick", "ring"]);
  const state13 = module.init(ctxOf(circleLayout(13), circleLayout(13).map((_, i) => String(i))));
  assert.equal(state13.sampled, false);
});

// ── Natpisi na platnu uz punu tabelu ─────────────────────────────────────────
test("path_badges_do_not_cover_cities_or_their_labels", () => {
  const fixture = load("held_karp.school");
  const state = module.init(fixtureCtx(fixture));
  const [width, height] = [468, 540];
  const { toScreen, toWorld } = makeTransform(fitView(fixture.points, width / height, 0.2), width, height, 28);
  const screens = fixture.points.map(([x, y]) => toScreen(x, y));
  const avoid = obstacles(screens, fixture.labels, { big: true });
  let badges = 0;
  for (const step of fixture.steps) {
    module.apply(state, step);
    if (step.type !== "subset") continue;
    const stage = createFakeStage({ width, height });
    stage.toScreen = toScreen;
    stage.toWorld = toWorld;
    stage.bigLabels = true;
    module.draw(stage, state, { t: 1, instant: true });
    const rects = stage.calls
      .filter(([name]) => name === "badge")
      .map(([, [x, y], text]) => {
        const [w, h] = badgeSize(text);
        return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      });
    for (const rect of rects) {
      badges += 1;
      for (const other of avoid) assert.equal(overlapArea(rect, other), 0, `natpis preko grada u koraku ${step.states}`);
      assert.ok(rect[0] >= 8 && rect[2] <= width - 8 && rect[1] >= 8 && rect[3] <= height - 8, "natpis van platna");
    }
    if (rects.length === 2) assert.equal(overlapArea(rects[0], rects[1]), 0, "natpisi jedan preko drugog");
  }
  assert.ok(badges > 30);
});

// ── Puna tabela sa 6 i 7 gradova ─────────────────────────────────────────────
test("active_cell_is_scrolled_clear_of_the_pinned_subset_column", () => {
  // (lijeva ivica ćelije, širina ćelije, širina zalijepljene kolone, širina okvira, skrol)
  assert.equal(revealColumn(120, 44, 112, 336, 0), 0, "već se vidi");
  assert.equal(revealColumn(332, 44, 112, 336, 0), 40, "desno van okvira");
  assert.equal(revealColumn(156, 44, 112, 336, 60), 44, "ispod zalijepljene kolone");
  assert.equal(revealColumn(200, 44, 112, 336, 40), 40, "vidi se, skrol ostaje");
  assert.equal(revealColumn(120, 44, 112, 0, 15), 15, "okvir bez širine");
});

test("full_table_is_denser_from_six_cities", () => {
  const dom = createFakeDom();
  globalThis.document = dom.document;
  try {
    const mounted = (n, labels) => {
      const points = circleLayout(n);
      const root = dom.element("div");
      module.aside.mount(root, module.init(ctxOf(points, labels ?? points.map((_, i) => String(i)))));
      return root;
    };
    // Sedam gradova: zbijen ispis podskupa i uže ćelije, da tabela stane u okvir.
    const seven = mounted(7);
    assert.equal(seven.byClass("is-dense").length, 1);
    const sets = seven.byClass("hk-set").map((cell) => cell.textContent);
    assert.ok(sets.includes("{0,1,3}") && sets.includes("{0,1,2,3,4,5,6}"), sets.slice(-3).join(" "));
    assert.equal(seven.byTag("tr").length, 1 + 63);
    // Pet gradova (školski primjer): ispis kao na maketi.
    const five = mounted(5, ["A", "B", "C", "D", "E"]);
    assert.equal(five.byClass("is-dense").length, 0);
    assert.ok(five.byClass("hk-set").map((cell) => cell.textContent).includes("{A, B, C}"));
  } finally {
    delete globalThis.document;
  }
});
