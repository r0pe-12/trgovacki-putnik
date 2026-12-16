// Grupe algoritama: redosljed, naslovi i oznaka (oblik i boja).
// Oblik i boju zadaje CSS (.mark[data-group]) da se razlikuju i bez boje.

export const GROUPS = [
  { key: "exact", title: "Tačni", short: "Tačni" },
  { key: "approx", title: "Aproksimacija sa garancijom", short: "Aproksimacija" },
  { key: "constructive", title: "Konstruktivne heuristike", short: "Konstruktivne" },
  { key: "local", title: "Lokalna pretraga", short: "Lokalna pretraga" },
  { key: "meta", title: "Metaheuristike", short: "Metaheuristike" },
];

const KEYS = new Set(GROUPS.map((g) => g.key));

export function groupByKey(key) {
  const group = GROUPS.find((g) => g.key === key);
  if (!group) throw new Error(`nepoznata grupa: ${key}`);
  return group;
}

// Element oznake grupe. Veličine iz dizajna: 14 (legenda), 10 (tabele, paneli), 9 (izbornik, skala trke).
export function groupMark(key, size = 10) {
  if (!KEYS.has(key)) throw new Error(`nepoznata grupa: ${key}`);
  const el = document.createElement("span");
  el.className = "mark";
  el.dataset.group = key;
  el.style.setProperty("--size", `${size}px`);
  el.setAttribute("aria-hidden", "true");
  return el;
}
