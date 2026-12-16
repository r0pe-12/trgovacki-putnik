// Held-Karp: tabela najkraćih puteva po podskupovima gradova, pa rekonstrukcija rute.
// Uz platno stoji tabela stanja (aside): do LIMITS.held_karp.fullUpTo gradova cijela,
// iznad toga prozor koji prati računanje (hk-window.js), a kad stiže samo uzorak
// stanja, lista pristiglih stanja (hk-list.js). U malim panelima nema tabele, samo
// traka napretka po veličini podskupa.

import { formatInt, formatNum, plural } from "../../format.js";
import { LIMITS, STEP_BUDGET } from "../../limits.js";
import {
  badgePlacer,
  baseState,
  describeDone,
  describeStart,
  drawCities,
  joinAnd,
  label,
  len,
  lerpPoint,
  names,
  track,
} from "./common.js";
import { mountList, updateList } from "./hk-list.js";
import {
  levelStates,
  members,
  mountWindow,
  reconCells,
  revealColumn,
  setLabel,
  updateWindow,
} from "./hk-window.js";

const TABLE_UP_TO = LIMITS.held_karp.fullUpTo;
const DENSE_FROM = 6; // od toliko gradova puna tabela ima zbijen ispis, da stane u okvir
const LISTED_CANDIDATES = 5; // više kandidata od ovoga se u opisu koraka ne nabraja

function totals(n) {
  if (n <= 3) return { states: 0, work: 0 };
  let work = 3 * (n - 1);
  for (let s = 2; s < n; s += 1) work += levelStates(n, s) * (s - 1);
  return { states: (n - 1) * 2 ** (n - 2), work };
}

// Vrsta prikaza uz platno: cijela tabela, prozor tabele ili lista pristiglih stanja.
const asideKind = (state) => (state.n <= TABLE_UP_TO ? "full" : state.sampled ? "list" : "window");

const setName = (state, mask) => `{${names(state, members(mask, state.n))}}`;

// Najbolji put 0 → … → end kroz gradove maske, po prethodnicima iz tabele.
function chain(state, mask, end) {
  const path = [end];
  let m = mask;
  let j = end;
  while (j !== 0) {
    const entry = state.table.get(m * state.n + j);
    if (!entry || entry.prev === null) return null;
    m ^= 1 << j;
    j = entry.prev;
    path.unshift(j);
  }
  return path;
}

// Grane poznate tokom rekonstrukcije: kraj rute i povratak u grad 0.
function reconEdges(path) {
  const edges = [];
  for (let i = 1; i < path.length; i += 1) edges.push([path[i - 1], path[i]]);
  if (path.length > 0 && path.at(-1) !== 0) edges.push([path.at(-1), 0]);
  else if (path.length > 1) edges.push([path.at(-1), path[0]]);
  return edges;
}

// Redovi tabele: podskupovi gradova 1, …, n−1 po veličini, pa leksikografski.
function subsetRows(n) {
  const rows = [];
  for (let size = 1; size < n; size += 1) {
    const pick = (from, chosen) => {
      if (chosen.length === size) {
        rows.push({ size, mask: chosen.reduce((m, city) => m | (1 << city), 1) });
        return;
      }
      for (let city = from; city < n; city += 1) pick(city + 1, [...chosen, city]);
    };
    pick(1, []);
  }
  return rows;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const aside = {
  mount(root, state) {
    const { n } = state;
    const kind = asideKind(state);
    if (kind === "list") return mountList(root, state);
    if (kind === "window") return mountWindow(root, state);
    root.replaceChildren();
    root.classList.add("hk");
    const head = el("div", "hk-head");
    const count = el("span", "hk-count");
    head.append(el("span", "eyebrow", "Tabela stanja C[S, j]"), count);

    const scroll = el("div", "hk-scroll");
    const dense = n >= DENSE_FROM;
    const table = el("table", dense ? "hk-table is-dense" : "hk-table");
    const rowName = (mask) => (dense ? `{${members(mask, n).map((city) => label(state, city)).join(",")}}` : setName(state, mask));
    const headRow = el("tr");
    headRow.append(el("th", "hk-set", "Podskup S"));
    for (let j = 1; j < n; j += 1) headRow.append(el("th", "", `j = ${label(state, j)}`));
    const thead = el("thead");
    thead.append(headRow);
    const tbody = el("tbody");
    const cells = new Map();
    const rows = new Map();
    let lastSize = 0;
    for (const { size, mask } of subsetRows(n)) {
      const row = el("tr");
      if (size !== lastSize && lastSize !== 0) row.classList.add("hk-first");
      lastSize = size;
      row.append(el("th", "hk-set", rowName(mask)));
      for (let j = 1; j < n; j += 1) {
        const cell = el("td");
        if (mask & (1 << j)) {
          cell.textContent = "·";
          cells.set(mask * n + j, cell);
        }
        row.append(cell);
      }
      rows.set(mask, row);
      tbody.append(row);
    }
    table.append(thead, tbody);
    scroll.append(table);

    const legend = el("ul", "hk-legend");
    const lines = [];
    const items = ["is-active", "is-chosen", "is-rejected"].map((kind) => {
      const item = el("li");
      const text = el("span");
      item.append(el("span", `hk-swatch ${kind}`), text);
      legend.append(item);
      lines.push(item);
      return text;
    });
    root.append(head, scroll, legend);
    root.hk = { kind: "full", n, count, scroll, cells, rows, items, lines, marked: [], step: undefined };
    return aside.update(root, state);
  },

  update(root, state) {
    const view = root.hk;
    const kind = asideKind(state);
    if (!view || view.n !== state.n || view.kind !== kind) return aside.mount(root, state);
    if (kind === "list") return updateList(root, state);
    if (kind === "window") return updateWindow(root, state);
    if (view.step === state.step) return undefined;
    view.step = state.step;
    view.count.textContent = `${formatInt(state.states)} / ${formatInt(state.total)}`;
    for (const [key, cell] of view.cells) {
      const entry = state.table.get(key);
      const text = entry ? formatNum(entry.cost, 2) : "·";
      if (cell.textContent !== text) cell.textContent = text;
    }
    for (const [node, name] of view.marked) node.classList.remove(name);
    view.marked = [];
    const mark = (node, name) => {
      if (!node) return;
      node.classList.add(name);
      view.marked.push([node, name]);
    };
    const current = state.step?.type === "subset" ? state.current : null;
    let chosen = "";
    let rejected = "";
    if (current) {
      const row = view.rows.get(current.mask);
      mark(row, "is-active");
      mark(view.cells.get(current.mask * state.n + current.end), "is-active");
      const base = (current.mask ^ (1 << current.end)) * state.n;
      for (const candidate of current.cands ?? []) {
        mark(view.cells.get(base + candidate.k), candidate.k === current.prev ? "is-chosen" : "is-rejected");
      }
      if (current.cands?.length) {
        chosen = ` (${label(state, current.prev)})`;
        const others = current.cands.filter((c) => c.k !== current.prev).map((c) => label(state, c.k));
        if (others.length) rejected = ` (${others.join(", ")})`;
      }
      // Skrolovanje samo unutar tabele; stranica ostaje gdje je.
      if (row) {
        const top = row.offsetTop - view.scroll.clientHeight / 2 + row.offsetHeight / 2;
        view.scroll.scrollTop = Math.max(0, top);
        const cell = view.cells.get(current.mask * state.n + current.end);
        if (cell) {
          const fixed = row.children[0]?.offsetWidth ?? 0;
          const left = revealColumn(cell.offsetLeft, cell.offsetWidth, fixed, view.scroll.clientWidth, view.scroll.scrollLeft);
          if (left !== view.scroll.scrollLeft) view.scroll.scrollLeft = left;
        }
      }
    }
    // Rekonstrukcija: stanja preko kojih ruta ide, posljednje pročitano je aktivno.
    const route = state.recon ? reconCells(state.recon.path, state.n) : [];
    route.forEach(({ mask, end }, i) => {
      const cell = view.cells.get(mask * state.n + end);
      const last = i === route.length - 1 && !state.done && state.recon.path[0] !== 0;
      mark(cell, last ? "is-active" : "is-chosen");
      if (last) {
        const row = view.rows.get(mask);
        mark(row, "is-active");
        if (row) view.scroll.scrollTop = Math.max(0, row.offsetTop - view.scroll.clientHeight / 2 + row.offsetHeight / 2);
      }
    });
    view.items[0].textContent = state.recon ? "Stanje do kog je rekonstrukcija stigla" : "Stanje koje se upravo računa";
    view.items[1].textContent = state.recon ? "Stanja na najkraćoj ruti" : `Pročitano: izabrani prethodnik${chosen}`;
    view.items[2].textContent = `Pročitano: odbačeni kandidat${rejected}`;
    view.lines[0].hidden = Boolean(state.recon && state.done);
    view.lines[2].hidden = Boolean(state.recon);
    return undefined;
  },
};

// Traka napretka: n − 1 segmenata, po jedan za svaku veličinu podskupa.
function drawProgress(stage, state) {
  const { n } = state;
  const compact = state.ctx.compact;
  const pad = compact ? 12 : 28;
  const y = compact ? stage.height - 10 : 76;
  const gap = compact ? 3 : 6;
  const count = Math.max(n - 1, 1);
  const width = (stage.width - 2 * pad - gap * (count - 1)) / count;
  let before = 0;
  for (let s = 1; s < n; s += 1) {
    const size = levelStates(n, s);
    const share = Math.min(1, Math.max(0, (state.states - before) / size));
    before += size;
    const x0 = pad + (s - 1) * (width + gap);
    stage.polyline([stage.toWorld(x0, y), stage.toWorld(x0 + width, y)], "faint");
    if (share > 0) {
      stage.polyline([stage.toWorld(x0, y), stage.toWorld(x0 + width * share, y)], "accent-thick");
    }
  }
  if (!compact) {
    stage.badge(
      [pad, y + 22],
      `riješeno ${formatInt(state.states)} / ${formatInt(state.total)} stanja`,
      "bare-left",
    );
  }
}

export default {
  name: "held_karp",
  pace: { level: 0.5, subset: 0.5, reconstruct: 1, done: 1 },
  legend: [
    { style: "accent-thick", label: "Najkraći put kroz podskup" },
    { style: "muted-dashed", label: "Odbačeni kandidat" },
  ],
  aside,

  // Legenda prati ono što je na platnu: put i kandidati se crtaju samo dok stižu
  // sva stanja, rekonstrukcija crta grane rute, a na kraju ostaje samo ruta.
  legendFor(state) {
    if (state.done) return [{ style: "route-final", label: "Najkraća ruta" }];
    if (state.recon) {
      return [
        { style: "accent", label: "Rekonstruisani dio rute" },
        { style: "accent-thick", label: "Grana koja se upravo čita" },
      ];
    }
    if (state.sampled) {
      // U uzorku se put zna samo za početna stanja (grana iz polaznog grada).
      const ring = { style: "ring", label: "Gradovi podskupa koji se računa" };
      return state.size <= 1 ? [this.legend[0], ring] : [ring];
    }
    return this.legend;
  },

  // Da li se uz platno crta tabela stanja: uvijek kad algoritam ima šta da računa.
  hasTable(ctx) {
    return !ctx.compact && ctx.n > 3;
  },

  init(ctx) {
    const total = totals(ctx.n);
    return {
      ...baseState(ctx),
      states: 0,
      total: total.states,
      totalWork: total.work,
      size: 0,
      keepTable: ctx.n <= TABLE_UP_TO || !ctx.compact,
      tabular: !ctx.compact && ctx.n > 3,
      table: new Map(), // maska · n + kraj → { cost, computed, prev }; samo pristigla stanja
      // Neka stanja ne stižu (sažeti režim iznad budžeta koraka). Uz platno
      // laboratorije se to zna unaprijed; inače se vidi iz prvog preskoka.
      sampled: !ctx.compact && total.states > STEP_BUDGET.minor,
      arrived: [], // stanja trenutne veličine podskupa koja su stigla, redom: { mask, end, cost }
      current: null, // { mask, end, cost, computed, prev, cands }
      recon: null, // { path, edge }
    };
  },

  apply(state, step) {
    track(state, step);
    const before = state.states;
    state.states = step.states;
    if (step.type === "level") {
      if (step.size !== state.size) state.arrived = [];
      state.size = step.size;
      state.current = null;
    } else if (step.type === "subset") {
      const { mask, end, cost } = step;
      const n = state.n;
      const inside = members(mask, n).filter((city) => city !== 0);
      // Kumulativni broj stanja skače za više od jedan: stiže uzorak.
      if (step.states - before > 1) state.sampled = true;
      if (inside.length !== state.size) state.arrived = [];
      state.size = inside.length;
      if (state.keepTable && n > TABLE_UP_TO) state.arrived.push({ mask, end, cost });
      let cands = null;
      let prev = null; // prethodnik se zna samo kad su stigla sva stanja iz kojih se čita
      let computed = cost;
      if (inside.length === 1) {
        cands = [];
        prev = 0;
        computed = state.ctx.dist(0, end);
      } else if (state.keepTable && !state.sampled) {
        // Kandidati: pretposljednji grad k, cijena iz već upisanog stanja.
        const base = (mask ^ (1 << end)) * n;
        cands = [];
        for (const k of inside) {
          if (k === end) continue;
          const entry = state.table.get(base + k);
          if (!entry) {
            cands = null;
            break;
          }
          cands.push({ k, cost: entry.cost + state.ctx.dist(k, end) });
        }
        if (cands) {
          computed = Infinity;
          for (const candidate of cands) {
            if (candidate.cost < computed) {
              computed = candidate.cost;
              prev = candidate.k;
            }
          }
        }
      }
      if (state.keepTable) state.table.set(mask * n + end, { cost, computed, prev });
      state.current = { mask, end, cost, computed, prev, cands };
    } else if (step.type === "reconstruct") {
      state.size = Math.max(state.n - 1, 0);
      state.current = null;
      state.recon = { path: step.path, edge: step.edge };
    } else if (step.type === "done") {
      state.current = null;
      // Ruta je poznata: put rekonstrukcije se dopunjava do polaznog grada, i kad
      // posljednji koraci rekonstrukcije nisu stigli.
      const path = state.recon?.path;
      if (path && path[0] !== 0 && step.order.length === state.n && step.order[0] === 0) {
        const forward = step.order.at(-1) === path.at(-1);
        state.recon = { ...state.recon, path: forward ? step.order : [0, ...step.order.slice(1).reverse()] };
      }
    }
  },

  describe(state, step) {
    if (!step) {
      return describeStart("Rješavam prvo male podskupove gradova, pa od njih gradim veće.");
    }
    const home = label(state, 0);
    if (step.type === "level") {
      if (step.size <= 1) {
        return {
          title: `Počinjem od najmanjih podskupova: grad ${home} i još jedan grad.`,
          detail: "Do svakog takvog grada vodi samo jedna grana, pa je to i najkraći put (L1).",
        };
      }
      return {
        title: `Prelazim na podskupove sa ${formatInt(step.size)} ${plural(step.size, "gradom", "grada", "gradova")} pored ${home}.`,
        detail: "Svako stanje računam iz stanja sa jednim gradom manje, a ona su već u tabeli (L2).",
      };
    }
    if (step.type === "subset") {
      const { mask, end, cost } = step;
      const cell = `C[${setName(state, mask)}, ${label(state, end)}]`;
      const current = state.current;
      const middle = members(mask, state.n).filter((city) => city !== 0 && city !== end);
      if (middle.length === 0) {
        return {
          title: `Upisujem ${cell} = ${len(state, cost)}: put iz ${home} pravo u ${label(state, end)}.`,
          detail: "Ovo je početno stanje: u podskupu je samo jedan grad pored polaznog, pa nema šta da se bira (L1).",
        };
      }
      const through =
        middle.length <= 6
          ? joinAnd(middle.map((city) => label(state, city)))
          : `još ${formatInt(middle.length)} gradova`;
      const title = `Računam ${cell}: najkraći put koji kreće iz ${home}, prođe kroz ${through} i završi u ${label(state, end)}.`;
      const cands = current?.cands;
      if (!cands || cands.length === 0) {
        return {
          title,
          detail: `Probam svaki grad podskupa kao pretposljednji i uzimam najkraći put: ${len(state, cost)}. Upisujem ga i pamtim prethodnika (L5, L6).`,
        };
      }
      const prevName = label(state, current.prev);
      if (cands.length > LISTED_CANDIDATES) {
        return {
          title,
          detail: `Pretposljednji grad može biti bilo koji od ostalih ${formatInt(cands.length)} gradova podskupa. Najkraći put ide preko ${prevName}: ${len(state, cost)}. Upisujem ${len(state, cost)} i pamtim prethodnika ${prevName} (L5, L6).`,
        };
      }
      if (cands.length === 1) {
        return {
          title,
          detail: `Pretposljednji grad može biti samo ${prevName}, i tada je put dug ${len(state, cost)}. Upisujem ${len(state, cost)} i pamtim prethodnika ${prevName} (L5, L6).`,
        };
      }
      const options = joinAnd(cands.map((c) => label(state, c.k))).replace(/ i (?=[^ ]+$)/, " ili ");
      const costs = cands.map((c, i) =>
        i === 0
          ? `Preko ${label(state, c.k)} put je dug ${len(state, c.cost)}`
          : `preko ${label(state, c.k)} ${len(state, c.cost)}`,
      );
      const list =
        costs.length === 2 ? `${costs[0]}, a ${costs[1]}` : `${costs.slice(0, -1).join(", ")}, a ${costs.at(-1)}`;
      return {
        title,
        detail: `Pretposljednji grad može biti ${options}. ${list}. Upisujem ${len(state, cost)} i pamtim prethodnika ${prevName} (L5, L6).`,
      };
    }
    if (step.type === "reconstruct") {
      const [from, to] = step.edge;
      if (step.path.length === 1) {
        return {
          title: `Tabela je puna. Najkraća ruta se u grad ${home} vraća iz grada ${label(state, from)}.`,
          detail: `Za taj grad je zbir puta kroz sve gradove i povratka u ${home} najmanji (L7). Odatle idem unazad po prethodnicima (L8).`,
        };
      }
      if (from === 0) {
        return {
          title: `Stigao sam do polaznog grada ${home}. Ruta je ${names(state, step.path)}.`,
          detail: "Svaki prethodnik je pročitan iz tabele, bez novog računanja (L8).",
        };
      }
      return {
        title: `Idem unazad: prije grada ${label(state, to)} u ruti je grad ${label(state, from)}.`,
        detail: `Prethodnika čitam iz tabele. Kraj rute do sada: ${names(state, step.path)} (L8).`,
      };
    }
    return describeDone(state, {
      exact: true,
      line: "L9",
      tail: `Riješio sam ${formatInt(state.states)} stanja umjesto da provjeravam svaku rutu posebno.`,
    });
  },

  caption(state) {
    if (state.done) return state.work === 0 ? "postoji samo jedna ruta" : "najkraća ruta";
    if (state.recon) return "rekonstrukcija rute unazad, po prethodnicima";
    if (state.current) {
      const { mask, end } = state.current;
      if (state.n > TABLE_UP_TO) {
        if (!state.tabular) return `podskupovi veličine ${formatInt(state.size)} · kraj ${label(state, end)}`;
        return `podskup ${setLabel(state.ctx.labels, mask, state.n)} · kraj ${label(state, end)}`;
      }
      return `podskup ${setName(state, mask)} · kraj ${label(state, end)}`;
    }
    if (state.size > 0) return `podskupovi veličine ${formatInt(state.size)}`;
    return "tabela najkraćih puteva po podskupovima";
  },

  stats(state) {
    return [
      { label: "RIJEŠENA STANJA", value: formatInt(state.states), note: `od ${formatInt(state.total)}` },
      {
        label: "VELIČINA PODSKUPA",
        value: `${formatInt(state.size)} / ${formatInt(Math.max(state.n - 1, 0))}`,
        note: state.n > 0 ? `gradova u S bez ${label(state, 0)}` : "",
      },
      { label: "RAD", value: formatInt(state.work), note: `od ${formatInt(state.totalWork)} prelaza` },
      {
        label: "DUŽINA RUTE",
        value: state.done ? len(state, state.best.length) : "–",
        note: state.done ? "najkraća ruta" : "tek na liniji L7",
      },
    ];
  },

  raceLine(state) {
    if (state.done) return `ruta ${len(state, state.best.length)}`;
    if (state.recon) return "rekonstrukcija rute";
    return `stanja ${formatInt(state.states)} / ${formatInt(state.total)}`;
  },

  draw(stage, state) {
    const { points } = state.ctx;
    if (state.done) {
      stage.route(state.best.order, "route-final");
      drawCities(stage, state);
      return;
    }
    if (state.recon) {
      const edges = reconEdges(state.recon.path);
      stage.edges(edges, "accent");
      stage.edges([state.recon.edge], "accent-thick");
      if (!state.tabular) drawProgress(stage, state);
      drawCities(stage, state, { rings: state.recon.edge });
      return;
    }
    const current = state.current;
    if (!state.tabular || !current) {
      if (!state.tabular && state.n > 3) drawProgress(stage, state);
      drawCities(stage, state);
      return;
    }
    const { mask, end, prev, cands, cost } = current;
    const inside = members(mask, state.n);
    const dim = new Set();
    for (let city = 0; city < state.n; city += 1) if (!inside.includes(city)) dim.add(city);
    const rejected = (cands ?? []).filter((c) => c.k !== prev);
    stage.edges(rejected.map((c) => [c.k, end]), "muted-dashed");
    const path = chain(state, mask, end);
    if (path) stage.route(path, "accent-thick", { closed: false });
    drawCities(stage, state, { rings: inside, dim });
    // Natpisi uz put samo uz punu tabelu; sa više gradova bi prekrili platno.
    // Stoje uz svoju granu, pomjereni toliko da ne prekriju grad ni njegovu oznaku.
    if (state.n > TABLE_UP_TO) return;
    const put = badgePlacer(stage, state);
    if (path && path.length >= 2) {
      const [x, y] = lerpPoint(points, path.at(-2), end, 0.5);
      const text = `${path.map((city) => label(state, city)).join(" ")} = ${len(state, cost)}`;
      put(stage.toScreen(x, y), text, "accent");
    }
    if (rejected.length > 0) {
      const cheapest = rejected.reduce((a, b) => (b.cost < a.cost ? b : a));
      const [x, y] = lerpPoint(points, cheapest.k, end, 0.5);
      put(stage.toScreen(x, y), `preko ${label(state, cheapest.k)}: ${len(state, cheapest.cost)}`, "muted");
    }
  },
};
