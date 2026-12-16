// Sadržaj „Svrha i primjena”: jedan izvor (web/data/primjene.json) i pristup njemu.

export async function loadContent() {
  const response = await fetch(new URL("../data/primjene.json", import.meta.url));
  if (!response.ok) throw new Error(`primjene.json: ${response.status}`);
  return response.json();
}

// Redni broj izvora (od 1), isti na cijeloj stranici i u README-u: redosljed u `sources`.
export function sourceNumber(content, id) {
  const index = content.sources.findIndex((s) => s.id === id);
  if (index < 0) throw new Error(`nepoznat izvor: ${id}`);
  return index + 1;
}

function sourceById(content, id) {
  return content.sources[sourceNumber(content, id) - 1];
}

function sortedIds(content, ids) {
  return [...new Set(ids)].sort((a, b) => sourceNumber(content, a) - sourceNumber(content, b));
}

// → { purpose, use, sources: Source[], structures: Structure[] }
export function purposeFor(content, algo) {
  const entry = Object.hasOwn(content.algorithms, algo) ? content.algorithms[algo] : null;
  if (!entry) throw new Error(`nepoznat algoritam: ${algo}`);
  const structures = entry.structures.map((id) => {
    const structure = content.structures.find((s) => s.id === id);
    if (!structure) throw new Error(`nepoznata struktura: ${id}`);
    return structure;
  });
  return {
    purpose: entry.purpose,
    use: entry.use,
    sources: sortedIds(content, entry.sources).map((id) => sourceById(content, id)),
    structures,
  };
}

// „[1][4]”: svaka veza vodi na #izvor-<id> u spisku izvora.
export function renderRefs(content, ids) {
  const fragment = document.createDocumentFragment();
  for (const id of sortedIds(content, ids)) {
    const number = sourceNumber(content, id);
    const link = document.createElement("a");
    link.className = "ref";
    link.href = `#izvor-${id}`;
    link.textContent = `[${number}]`;
    link.title = sourceById(content, id).title;
    link.setAttribute("aria-label", `Izvor ${number}`);
    fragment.append(link);
  }
  return fragment;
}

function accessedLabel(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day}. ${month}. ${year}.`;
}

// Autori, naslov i izdanje jednog izvora, sa tačno jednom tačkom na kraju.
export function sourceHead(source) {
  const head = [source.authors, `„${source.title}”`, source.published].filter(Boolean).join(", ");
  return `${head.replace(/\.+$/, "")}.`;
}

// <ol> svih izvora sa id="izvor-<id>" (koristi ga sekcija Kraj).
export function renderSourceList(content) {
  const list = document.createElement("ol");
  list.className = "source-list";
  for (const source of content.sources) {
    const item = document.createElement("li");
    item.id = `izvor-${source.id}`;
    item.append(`${sourceHead(source)} `);
    if (source.url) {
      const link = document.createElement("a");
      link.href = source.url;
      link.rel = "noopener";
      link.textContent = source.url.replace(/^https?:\/\//, "");
      item.append(link, " ");
    }
    item.append(`(pročitano ${accessedLabel(source.accessed)})`);
    list.append(item);
  }
  return list;
}
