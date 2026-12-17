// Tema: atribut data-theme na <html>, pamti se u localStorage pod ključem "tsp-tema".

const KEY = "tsp-tema";
const THEMES = ["tamna", "svijetla"];
const FADE_MS = 200;
const listeners = new Set();
let fadeTimer = 0;

function stored() {
  try {
    const value = localStorage.getItem(KEY);
    return THEMES.includes(value) ? value : null;
  } catch {
    return null; // privatni režim ili isključeno skladište
  }
}

export function currentTheme() {
  const value = document.documentElement.dataset.theme;
  return THEMES.includes(value) ? value : "tamna";
}

function syncSwitch() {
  const theme = currentTheme();
  for (const button of document.querySelectorAll("[data-theme-set]")) {
    button.setAttribute("aria-pressed", String(button.dataset.themeSet === theme));
  }
}

export function setTheme(theme, { animate = true } = {}) {
  if (!THEMES.includes(theme)) return;
  const root = document.documentElement;
  const changed = currentTheme() !== theme || root.dataset.theme !== theme;
  if (animate && changed) {
    // Prelaz boja traje 200 ms; klasa se skida da ne smeta drugim animacijama.
    root.classList.add("theme-fade");
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), FADE_MS + 50);
  }
  root.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // tema važi do zatvaranja stranice
  }
  syncSwitch();
  // Boja trake browsera na telefonu prati pozadinu teme.
  const bg = cssVar("--bg");
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
  if (changed) for (const cb of [...listeners]) cb(theme);
}

export function initTheme() {
  setTheme(stored() ?? "tamna", { animate: false });
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-theme-set]");
    if (button) setTheme(button.dataset.themeSet);
  });
}

// Sekcije sa canvasom ovdje traže ponovno crtanje. Vraća funkciju za odjavu.
export function onThemeChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Trenutna vrijednost CSS promjenljive, npr. cssVar("--g-local").
export function cssVar(name, el = document.documentElement) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}
