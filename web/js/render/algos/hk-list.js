// Lista stanja Held-Karpa za pokretanja u kojima stiže samo uzorak stanja (od
// broja gradova za koji stanja ima više od budžeta koraka). Tabela sa kolonom za
// svaki krajnji grad bi tu bila skoro prazna i šira od okvira, pa svako pristiglo
// stanje dobija jedan red: podskup, krajnji grad, cijena.
// Čvorovi se prave jednom; korak mijenja samo ono što se promijenilo.

import { formatInt, formatNum } from "../../format.js";
import {
  WINDOW_ROWS,
  el,
  mountProgress,
  reconCells,
  rowsThatFit,
  setLabel,
  slide,
  updateProgress,
} from "./hk-window.js";

// Šta lista prikazuje za dato stanje prikaza. Bez DOM-a, da se može testirati.
//   rows    redovi: { mask, label, end, cost } ili null za prazan red
//   active  red stanja koje je upravo stiglo ili do kog je stigla rekonstrukcija
//   route   redovi stanja na ruti (rekonstrukcija)
export function stateList(state, { rows = WINDOW_ROWS, start = 0 } = {}) {
  const { n } = state;
  const name = (city) => state.ctx.labels[city] ?? String(city);
  const out = {
    start: 0,
    size: state.size,
    level: `${formatInt(state.size)} od ${formatInt(Math.max(n - 1, 0))}`,
    count: `${formatInt(state.states)} / ${formatInt(state.total)}`,
    phase: state.recon ? "route" : "table",
    rows: [],
    active: null,
    route: [],
  };
  const row = (mask, end, cost) => ({
    mask,
    label: setLabel(state.ctx.labels, mask, n),
    end: name(end),
    cost: cost === null ? "·" : formatNum(cost, 2), // tačka: stanje nije bilo u uzorku
  });
  let shown;
  if (state.recon) {
    const { path } = state.recon;
    const cells = reconCells(path, n);
    // Kad je ruta poznata do polaznog grada, cijena stanja na njoj je dužina puta
    // od polaznog grada do krajnjeg grada tog stanja; prije toga samo ako je stiglo.
    const prefix = new Map();
    if (path[0] === 0) {
      let length = 0;
      for (let i = 1; i < path.length; i += 1) {
        length += state.ctx.dist(path[i - 1], path[i]);
        prefix.set(path[i], length);
      }
    }
    const costOf = ({ mask, end }) => prefix.get(end) ?? state.table.get(mask * n + end)?.cost ?? null;
    out.start = slide(start, cells.length - 1, rows, n - 1, 0);
    shown = cells.slice(out.start, out.start + rows).map((cell) => row(cell.mask, cell.end, costOf(cell)));
    out.route = shown.map((_, i) => i);
    if (!state.done && path[0] !== 0 && shown.length > 0) out.active = shown.length - 1;
  } else {
    const arrived = state.arrived ?? [];
    const index = arrived.length - 1;
    // Redovi ispod aktivnog još nisu stigli, pa pri skoku ostaje pola prozora.
    out.start = slide(start, Math.max(index, 0), rows, Infinity, 0, Math.floor(rows / 2));
    shown = arrived.slice(out.start, out.start + rows).map((item) => row(item.mask, item.end, item.cost));
    if (state.current && index >= 0) out.active = index - out.start;
  }
  for (let i = 0; i < rows; i += 1) out.rows.push(shown[i] ?? null);
  return out;
}

const COLUMNS = ["label", "end", "cost"];
const SAMPLE_NOTE = "Stiže uzorak stanja: lista prikazuje ona koja su stigla, a ostala se računaju bez prikaza.";
const ROUTE_NOTE = "Tačka stoji uz stanja koja nisu bila u uzorku; njihove cijene se upisuju kad ruta stigne do polaznog grada.";

export function mountList(root, state) {
  const { n } = state;
  root.replaceChildren();
  root.classList.add("hk");
  const progress = mountProgress(root, n);

  const scroll = el("div", "hk-scroll");
  const table = el("table", "hk-table hk-list");
  const headRow = el("tr");
  headRow.append(el("th", "hk-set", "Podskup S"), el("th", "hk-end", "kraj j"), el("th", "hk-cost", "C[S, j]"));
  const thead = el("thead");
  thead.append(headRow);
  const body = el("tbody");
  table.append(thead, body);
  scroll.append(table);

  const legend = el("ul", "hk-legend");
  const items = ["is-active", "is-chosen"].map((kind) => {
    const item = el("li");
    const text = el("span", "", "–");
    item.append(el("span", `hk-swatch ${kind}`), text);
    legend.append(item);
    return { item, text };
  });
  const note = el("p", "hk-note", SAMPLE_NOTE);
  root.append(scroll, legend, note);

  // Broj redova se mjeri tek kad legenda i napomena zauzmu svoju visinu.
  const rows = rowsThatFit(scroll, 28 + 4);
  const slots = [];
  for (let i = 0; i < rows; i += 1) {
    const tr = el("tr", "is-empty");
    const cells = [el("th", "hk-set"), el("td", "hk-end"), el("td", "hk-cost")];
    tr.append(...cells);
    body.append(tr);
    slots.push({ tr, cells, texts: ["", "", ""], empty: true });
  }
  root.hk = {
    kind: "list", n, rows, start: 0, step: undefined,
    ...progress, slots, items, note, marked: [], texts: new Map(), quiet: null,
  };
  updateList(root, state);
}

export function updateList(root, state) {
  const view = root.hk;
  if (view.step === state.step) return;
  view.step = state.step;
  const write = (node, text) => {
    if (view.texts.get(node) === text) return;
    view.texts.set(node, text);
    node.textContent = text;
  };
  const model = stateList(state, { rows: view.rows, start: view.start });
  view.start = model.start;
  updateProgress(view, state, model, write);

  model.rows.forEach((row, i) => {
    const slot = view.slots[i];
    if (slot.empty !== !row) {
      slot.empty = !row;
      slot.tr.classList.toggle("is-empty", !row);
    }
    COLUMNS.forEach((key, c) => {
      const text = row ? row[key] : "";
      if (slot.texts[c] === text) return;
      slot.texts[c] = text;
      slot.cells[c].textContent = text;
      if (c === 0) slot.cells[c].title = text;
    });
  });

  for (const [node, mark] of view.marked) node.classList.remove(mark);
  view.marked = [];
  const mark = (node, kind) => {
    node.classList.add(kind);
    view.marked.push([node, kind]);
  };
  for (const i of model.route) if (i !== model.active) mark(view.slots[i].cells[2], "is-chosen");
  if (model.active !== null) {
    mark(view.slots[model.active].tr, "is-active");
    mark(view.slots[model.active].cells[2], "is-active");
  }

  const route = model.phase === "route";
  write(view.items[0].text, route ? "Stanje do kog je rekonstrukcija stigla" : "Stanje koje je upravo stiglo");
  write(view.items[1].text, "Stanja na najkraćoj ruti");
  const hide = [route && model.active === null, !route];
  view.items.forEach(({ item }, i) => {
    if (item.hidden !== hide[i]) item.hidden = hide[i];
  });
  // Tokom rekonstrukcije cijene stanja koja nisu bila u uzorku nisu poznate dok
  // ruta ne stigne do polaznog grada.
  const unknown = route && model.rows.some((row) => row && row.cost === "·");
  write(view.note, unknown ? ROUTE_NOTE : SAMPLE_NOTE);
  const quiet = route && !unknown;
  if (view.quiet !== quiet) {
    view.quiet = quiet;
    view.note.hidden = quiet;
  }
}
