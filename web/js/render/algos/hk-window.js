// Prozor tabele stanja Held-Karpa, za više gradova nego što staje u punu tabelu.
// Prikazuje nekoliko podskupova trenutne veličine oko stanja koje se rješava:
// kad stižu sva stanja, to su susjedni podskupovi redom kojim ih algoritam obilazi;
// kad stiže uzorak, to su samo podskupovi čija su stanja zaista stigla.
// Čvorovi se prave jednom; korak mijenja samo ćelije koje su se promijenile.

import { formatInt, formatNum } from "../../format.js";

export const WINDOW_ROWS = 12; // redova prozora kad se visina ne može izmjeriti
const MIN_ROWS = 6;
const MAX_ROWS = 16;
const CONTEXT = 2; // riješenih redova iznad aktivnog poslije pomjeranja prozora
const SET_CHARS = [10, 26]; // širina kolone podskupa, u znakovima
const LISTED = 4; // najviše odbačenih kandidata po imenu u legendi

export function binomial(n, k) {
  if (k < 0 || k > n) return 0;
  let value = 1;
  for (let i = 1; i <= k; i += 1) value = (value * (n - k + i)) / i;
  return Math.round(value);
}

// Podskupova veličine `size` (bez grada 0) i stanja u njima.
export const rowsInLevel = (n, size) => binomial(n - 1, size);
export const levelStates = (n, size) => binomial(n - 1, size) * size;

export function members(mask, n) {
  const out = [];
  for (let city = 0; city < n; city += 1) if (mask & (1 << city)) out.push(city);
  return out;
}

// Redni broj podskupa među podskupovima iste veličine, redom kojim ih algoritam
// obilazi (kombinacije gradova 1, …, n−1 leksikografski).
export function rankOf(mask, n) {
  const cities = members(mask, n).filter((city) => city !== 0);
  const size = cities.length;
  let rank = 0;
  let from = 1;
  cities.forEach((city, i) => {
    for (let v = from; v < city; v += 1) rank += binomial(n - 1 - v, size - 1 - i);
    from = city + 1;
  });
  return rank;
}

// Obrnuto: maska podskupa (sa gradom 0) na datom rednom broju.
export function subsetAt(rank, n, size) {
  let mask = 1;
  let left = rank;
  let city = 1;
  for (let i = 0; i < size; i += 1) {
    for (;;) {
      const after = binomial(n - 1 - city, size - 1 - i);
      if (left < after) break;
      left -= after;
      city += 1;
    }
    mask |= 1 << city;
    city += 1;
  }
  return mask;
}

// „{0,1,3,4}”; tri i više uzastopnih gradova pišu se kao raspon: „{0–5,7}”.
export function setLabel(labels, mask, n) {
  const cities = members(mask, n);
  const name = (city) => labels[city] ?? String(city);
  const parts = [];
  for (let i = 0; i < cities.length; ) {
    let j = i;
    while (j + 1 < cities.length && cities[j + 1] === cities[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${name(cities[i])}–${name(cities[j])}`);
    else for (let k = i; k <= j; k += 1) parts.push(name(cities[k]));
    i = j + 1;
  }
  return `{${parts.join(",")}}`;
}

// Stanja preko kojih ide rekonstrukcija, od punog skupa naniže. `path` je kraj
// rute poznat do sada (bez povratka u grad 0).
export function reconCells(path, n) {
  const cells = [];
  let mask = (1 << n) - 1;
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const end = path[i];
    if (end === 0) break;
    cells.push({ mask, end });
    mask ^= 1 << end;
  }
  return cells;
}

// Početak prozora: ostaje gdje je dok je aktivni red u njemu, inače skače tako
// da iznad aktivnog ostane `keep` redova. `ahead` redova se čuva ispod aktivnog.
function slide(start, index, rows, count, ahead, keep = CONTEXT) {
  const last = Math.max(0, count - rows);
  const s = Math.min(Math.max(start, 0), last);
  const bottom = s + rows - 1 - (s >= last ? 0 : ahead);
  if (index >= s && index <= bottom) return s;
  return Math.min(Math.max(index - keep, 0), last);
}

function cellText(state, mask, j) {
  if (!(mask & (1 << j))) return "";
  const entry = state.table.get(mask * state.n + j);
  // U uzorku se ne zna da li je stanje bez vrijednosti neriješeno ili samo nije stiglo.
  if (!entry) return state.sampled ? "" : "·";
  entry.text ??= formatNum(entry.cost, 2);
  return entry.text;
}

function rowOf(state, mask) {
  const cells = [];
  for (let j = 1; j < state.n; j += 1) cells.push(cellText(state, mask, j));
  return { mask, label: setLabel(state.ctx.labels, mask, state.n), cells };
}

// Šta prozor prikazuje za dato stanje prikaza. Bez DOM-a, da se može testirati.
//   rows    redovi prozora: { mask, label, cells } ili null za prazan red
//   active  [red, kolona] stanja koje se računa ili do kog je stigla rekonstrukcija
//   route   ćelije stanja na ruti (rekonstrukcija)
//   source  red iz kog se čita: podskup bez krajnjeg grada, izabrani i odbačeni
export function tableWindow(state, { rows = WINDOW_ROWS, start = 0 } = {}) {
  const { n } = state;
  const out = {
    start: 0,
    size: state.size,
    level: `${formatInt(state.size)} od ${formatInt(Math.max(n - 1, 0))}`,
    count: `${formatInt(state.states)} / ${formatInt(state.total)}`,
    sampled: Boolean(state.sampled),
    phase: state.recon ? "route" : "table",
    rows: [],
    active: null,
    route: [],
    source: null,
  };
  let masks;
  if (state.recon) {
    const cells = reconCells(state.recon.path, n);
    out.start = slide(start, cells.length - 1, rows, n - 1, 0);
    masks = cells.slice(out.start, out.start + rows).map((cell) => cell.mask);
    cells.forEach((cell, i) => {
      const row = i - out.start;
      if (row >= 0 && row < rows) out.route.push([row, cell.end - 1]);
    });
    if (!state.done && state.recon.path[0] !== 0 && out.route.length > 0) out.active = out.route.at(-1);
  } else if (state.sampled) {
    const arrived = state.arrived ?? [];
    const index = arrived.length - 1;
    // Redovi ispod aktivnog još nisu stigli, pa pri skoku ostaje pola prozora.
    out.start = slide(start, Math.max(index, 0), rows, Infinity, 0, Math.floor(rows / 2));
    masks = arrived.slice(out.start, out.start + rows);
    if (state.current && index >= 0) out.active = [index - out.start, state.current.end - 1];
  } else {
    const size = Math.max(state.size, 1);
    const count = rowsInLevel(n, size);
    const index = state.current ? rankOf(state.current.mask, n) : 0;
    out.start = slide(start, index, rows, count, CONTEXT);
    masks = [];
    for (let r = out.start; r < Math.min(count, out.start + rows); r += 1) masks.push(subsetAt(r, n, size));
    if (state.current) out.active = [index - out.start, state.current.end - 1];
  }
  for (let i = 0; i < rows; i += 1) out.rows.push(i < masks.length ? rowOf(state, masks[i]) : null);

  const current = state.recon ? null : state.current;
  if (current?.cands?.length) {
    const row = rowOf(state, current.mask ^ (1 << current.end));
    out.source = {
      ...row,
      chosen: current.prev - 1,
      rejected: current.cands.filter((c) => c.k !== current.prev).map((c) => c.k - 1),
    };
  }
  return out;
}

// ── Prikaz ──────────────────────────────────────────────────────────────────
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Red tabele sa svojim ćelijama i onim što je u njih posljednje upisano.
function makeRow(cols) {
  const tr = el("tr");
  const th = el("th", "hk-set");
  tr.append(th);
  const tds = [];
  for (let c = 0; c < cols; c += 1) {
    const td = el("td");
    tds.push(td);
    tr.append(td);
  }
  return { tr, th, tds, label: "", texts: new Array(cols).fill(""), empty: false };
}

function paintRow(slot, row, prefix = "") {
  if (slot.empty !== !row) {
    slot.empty = !row;
    slot.tr.classList.toggle("is-empty", !row);
  }
  const label = row ? prefix + row.label : "";
  if (slot.label !== label) {
    slot.label = label;
    slot.th.textContent = label;
    slot.th.title = label;
  }
  for (let c = 0; c < slot.tds.length; c += 1) {
    const text = row ? row.cells[c] : "";
    if (slot.texts[c] !== text) {
      slot.texts[c] = text;
      slot.tds[c].textContent = text;
    }
  }
}

// Koliko redova staje u visinu tabele (zaglavlje, red iz kog se čita, klizač).
function rowsThatFit(scroll) {
  const height = Number(scroll.clientHeight);
  if (!(height > 0)) return WINDOW_ROWS;
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.floor((height - 28 - 24 - 8) / 24)));
}

export function mountWindow(root, state) {
  const { n } = state;
  const cols = n - 1;
  const name = (city) => state.ctx.labels[city] ?? String(city);
  root.replaceChildren();
  root.classList.add("hk");

  const head = el("div", "hk-head");
  head.append(el("span", "eyebrow", "Tabela stanja C[S, j]"));
  const meta = el("div", "hk-meta");
  const size = el("span", "hk-size", "\u00a0"); // red zauzima visinu i prije prvog upisa
  const count = el("span", "hk-count");
  meta.append(size, count);
  const levels = el("div", "hk-levels");
  const fills = [];
  for (let s = 1; s < n; s += 1) {
    const level = el("span", "hk-level");
    const fill = el("span", "hk-level-fill");
    level.append(fill);
    levels.append(level);
    fills.push(fill);
  }

  const scroll = el("div", "hk-scroll");
  const table = el("table", "hk-table is-window");
  table.style.setProperty("--hk-cols", String(cols));
  const headRow = el("tr");
  const headSet = el("th", "hk-set", "Podskup S");
  headRow.append(headSet);
  for (let j = 1; j < n; j += 1) headRow.append(el("th", "", `j = ${name(j)}`));
  const thead = el("thead");
  thead.append(headRow);
  const columns = el("colgroup");
  columns.append(el("col", "hk-set-col"));
  const sourceBody = el("tbody", "hk-source");
  const source = makeRow(cols);
  sourceBody.append(source.tr);
  const body = el("tbody");
  table.append(columns, thead, sourceBody, body);
  scroll.append(table);

  const legend = el("ul", "hk-legend");
  const items = ["is-active", "is-chosen", "is-rejected"].map((kind) => {
    const item = el("li");
    const text = el("span", "", "–");
    item.append(el("span", `hk-swatch ${kind}`), text);
    legend.append(item);
    return { item, text };
  });
  const note = el("p", "hk-note", "Stiže uzorak stanja. Tabela prikazuje samo ona koja su stigla; ostala se računaju bez prikaza.");
  note.hidden = true;
  root.append(head, meta, levels, scroll, legend, note);

  // Broj redova se mjeri tek kad legenda zauzme svoju visinu.
  const rows = rowsThatFit(scroll);
  const slots = [];
  for (let i = 0; i < rows; i += 1) {
    const slot = makeRow(cols);
    slots.push(slot);
    body.append(slot.tr);
  }
  root.hk = {
    kind: "window", n, cols, rows, start: 0, step: undefined,
    size, count, fills, shares: new Array(cols).fill(""), scroll, table, headSet,
    source, sourceBody, slots, items, note, marked: [], texts: new Map(),
    chars: 0, level: -1, column: -1, sampled: null, bare: null,
  };
  updateWindow(root, state);
}

export function updateWindow(root, state) {
  const view = root.hk;
  if (view.step === state.step) return;
  view.step = state.step;
  const { n } = state;
  const name = (city) => state.ctx.labels[city] ?? String(city);
  const write = (node, text) => {
    if (view.texts.get(node) === text) return;
    view.texts.set(node, text);
    node.textContent = text;
  };
  const model = tableWindow(state, { rows: view.rows, start: view.start });
  view.start = model.start;
  write(view.size, `veličina s = ${model.level}`);
  write(view.count, model.count);

  // Traka napretka: po jedan segment za svaku veličinu podskupa.
  let before = 0;
  for (let s = 1; s < n; s += 1) {
    const all = levelStates(n, s);
    const share = Math.min(1, Math.max(0, (state.states - before) / all));
    before += all;
    const width = `${Math.round(share * 1000) / 10}%`;
    if (view.shares[s - 1] !== width) {
      view.shares[s - 1] = width;
      view.fills[s - 1].style.setProperty("width", width);
    }
  }

  model.rows.forEach((row, i) => paintRow(view.slots[i], row));
  paintRow(view.source, model.source, "iz ");
  // Red iz kog se čita postoji samo dok se računa iz stanja koja su sva stigla.
  const route = model.phase === "route";
  const bare = model.sampled || route || model.size <= 1;
  if (view.bare !== bare) {
    view.bare = bare;
    view.sourceBody.hidden = bare;
  }
  if (view.sampled !== model.sampled) {
    view.sampled = model.sampled;
    view.note.hidden = !model.sampled;
  }

  // Kolona podskupa je široka koliko najduži ispis; u okviru jedne veličine samo raste.
  let chars = model.size === view.level ? view.chars : SET_CHARS[0];
  for (const slot of [view.source, ...view.slots]) chars = Math.max(chars, slot.label.length);
  chars = Math.min(SET_CHARS[1], chars);
  view.level = model.size;
  if (chars !== view.chars) {
    view.chars = chars;
    view.table.style.setProperty("--hk-set", `${chars}ch`);
  }

  for (const [node, mark] of view.marked) node.classList.remove(mark);
  view.marked = [];
  const mark = (node, kind) => {
    if (!node) return;
    node.classList.add(kind);
    view.marked.push([node, kind]);
  };
  for (const [row, col] of model.route) mark(view.slots[row].tds[col], "is-chosen");
  if (model.active) {
    const [row, col] = model.active;
    mark(view.slots[row].tr, "is-active");
    mark(view.slots[row].tds[col], "is-active");
  }
  let chosen = "";
  let rejected = "";
  if (model.source) {
    mark(view.source.tds[model.source.chosen], "is-chosen");
    for (const col of model.source.rejected) mark(view.source.tds[col], "is-rejected");
    chosen = ` (${name(model.source.chosen + 1)})`;
    const others = model.source.rejected.map((col) => name(col + 1));
    if (others.length > LISTED) rejected = ` (${formatInt(others.length)})`;
    else if (others.length) rejected = ` (${others.join(", ")})`;
  }
  write(view.items[0].text, route ? "Stanje do kog je rekonstrukcija stigla" : "Stanje koje se upravo računa");
  write(view.items[1].text, route ? "Stanja na najkraćoj ruti" : `Pročitano: izabrani prethodnik${chosen}`);
  write(view.items[2].text, `Pročitano: ${model.source?.rejected.length > LISTED ? "odbačeni kandidati" : "odbačeni kandidat"}${rejected}`);
  const hide = [route && state.done, model.sampled && !route, model.sampled || route];
  view.items.forEach(({ item }, i) => {
    if (item.hidden !== hide[i]) item.hidden = hide[i];
  });

  // Aktivna kolona se dovodi u vidno polje; skroluje samo tabela, ne stranica.
  if (state.done && view.column !== -1) {
    view.column = -1;
    view.scroll.scrollLeft = 0;
  } else if (model.active && model.active[1] !== view.column) {
    view.column = model.active[1];
    const fixed = view.headSet.offsetWidth;
    const column = (view.table.offsetWidth - fixed) / view.cols;
    const left = model.active[1] * column;
    const visible = view.scroll.clientWidth - fixed;
    if (visible > 0 && column > 0) {
      // Skrol staje na granici kolone, da ispod kolone podskupa ne viri pola ćelije.
      const at = view.scroll.scrollLeft;
      if (left < at) view.scroll.scrollLeft = left;
      else if (left + column > at + visible) view.scroll.scrollLeft = Math.ceil((left + column - visible) / column) * column;
    }
  }
}
