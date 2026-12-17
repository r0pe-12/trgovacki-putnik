// Zaglavlje: koja je sekcija u prikazu i, na uskom ekranu, meni sa sekcijama i temom.

export const SECTION_NAMES = [
  ["uvod", "Uvod"],
  ["problem", "Problem"],
  ["laboratorija", "Laboratorija"],
  ["trka", "Trka"],
  ["mjerenja", "Mjerenja"],
  ["mapa", "Mapa"],
  ["kraj", "Kraj"],
];

// Posljednja sekcija čiji je vrh iznad linije čitanja; `tops` je [[id, vrh], …].
export function activeSection(tops, line) {
  let active = null;
  for (const [id, top] of tops) if (top <= line) active = id;
  return active;
}

// Natpis dugmeta menija: redni broj i ime sekcije u prikazu.
export function menuLabel(id) {
  const index = Math.max(0, SECTION_NAMES.findIndex(([key]) => key === id));
  return { no: String(index + 1).padStart(2, "0"), name: SECTION_NAMES[index][1] };
}

const HEADER_PX = 56;

export function initNav() {
  const header = document.querySelector(".site-header");
  const toggle = header?.querySelector(".menu-toggle");
  const menu = header?.querySelector(".site-menu");
  const links = new Map(
    [...document.querySelectorAll(".site-nav a[href^='#']")].map((a) => [a.hash.slice(1), a]),
  );
  const sections = [...document.querySelectorAll("main > section[id]")];
  const noEl = toggle?.querySelector(".menu-no");
  const nameEl = toggle?.querySelector(".menu-name");

  const setOpen = (open) => {
    if (!toggle || !menu) return;
    header.classList.toggle("is-menu-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  const isOpen = () => header?.classList.contains("is-menu-open");

  // Veza u zaglavlju za sekciju koja je trenutno u prikazu dobija boju teksta.
  let scheduled = false;
  const update = () => {
    scheduled = false;
    const line = HEADER_PX + window.innerHeight * 0.35;
    const active = activeSection(sections.map((section) => [section.id, section.getBoundingClientRect().top]), line);
    for (const [id, link] of links) {
      const on = id === active;
      link.classList.toggle("is-active", on);
      if (on) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    const label = menuLabel(active);
    if (noEl && noEl.textContent !== label.no) noEl.textContent = label.no;
    if (nameEl && nameEl.textContent !== label.name) nameEl.textContent = label.name;
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  // Sekcije dobijaju sadržaj poslije učitavanja: visina se mijenja bez skrolovanja,
  // pa bi natpis ostao na sekciji koja je bila u prikazu dok su bile prazne.
  const main = document.querySelector("main");
  if (main && typeof ResizeObserver !== "undefined") new ResizeObserver(schedule).observe(main);
  update();

  if (!toggle || !menu) return;
  toggle.addEventListener("click", () => setOpen(!isOpen()));
  // Izbor sekcije zatvara meni; izbor teme ne, da se vidi šta se promijenilo.
  menu.addEventListener("click", (event) => {
    if (event.target.closest?.("a[href^='#']")) setOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (isOpen() && !event.target.closest?.(".site-menu, .menu-toggle")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
  // Na širem prozoru meni je obična traka: ne ostaje „otvoren” poslije okretanja telefona.
  window.matchMedia?.("(min-width: 768px)").addEventListener?.("change", () => setOpen(false));
}
