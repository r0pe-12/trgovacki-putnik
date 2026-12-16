// Ulaz stranice: tema, podaci, motor (poslije događaja load) i montiranje sekcija.

import { loadContent } from "./content.js";
import { createEngine } from "./engine/bridge.js";
import { motion } from "./motion.js";
import * as charts from "./sections/charts.js";
import * as intro from "./sections/intro.js";
import * as lab from "./sections/lab.js";
import * as map from "./sections/map.js";
import * as outro from "./sections/outro.js";
import * as problem from "./sections/problem.js";
import * as race from "./sections/race.js";
import { createStore } from "./store.js";
import { initTheme } from "./theme.js";

// [id sekcije, modul sa mount(el, app)]. Kasniji zadaci dopunjuju po jedan red;
// sekcija bez modula ostaje prazna.
const SECTIONS = [
  ["uvod", intro],
  ["problem", problem],
  ["laboratorija", lab],
  ["trka", race],
  ["mjerenja", charts],
  ["mapa", map],
  ["kraj", outro],
];

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

function pageLoaded() {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
}

// Veza u zaglavlju za sekciju koja je trenutno u prikazu dobija boju teksta.
function trackActiveSection() {
  const links = new Map(
    [...document.querySelectorAll(".site-nav a[href^='#']")].map((a) => [a.hash.slice(1), a]),
  );
  const sections = [...document.querySelectorAll("main > section[id]")];
  let scheduled = false;
  const update = () => {
    scheduled = false;
    const line = 56 + window.innerHeight * 0.35;
    let active = null;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= line) active = section.id;
    }
    for (const [id, link] of links) {
      const on = id === active;
      link.classList.toggle("is-active", on);
      if (on) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
}

async function boot() {
  initTheme();
  trackActiveSection();

  const app = { engine: null, store: createStore(), registry: null, content: null, motion };

  try {
    app.registry = await loadJson(new URL("../data/registry.json", import.meta.url));
  } catch (error) {
    console.error("registry.json se nije učitao", error);
  }
  try {
    app.content = await loadContent();
  } catch (error) {
    console.error("primjene.json se nije učitao", error);
  }

  // Motor se pravi tek poslije load, da uvod i fontovi krenu prije Pythona.
  await pageLoaded();
  try {
    app.engine = createEngine({ workerUrl: new URL("./engine/worker.js", import.meta.url) });
  } catch (error) {
    console.error("motor se nije pokrenuo", error);
  }

  for (const [id, module] of SECTIONS) {
    const el = document.getElementById(id);
    if (!el || !module) continue;
    try {
      await module.mount(el, app);
      // Sekcija ulazi kad prvi put uđe u prikaz; uvod i kraj to rade sami.
      if (id !== "uvod" && id !== "kraj") {
        for (const part of el.querySelectorAll(":scope > .section-head, :scope > .section-body")) motion.reveal(part);
      }
    } catch (error) {
      // Greška jedne sekcije ne smije oboriti ostale.
      console.error(`sekcija ${id} se nije montirala`, error);
    }
  }
  // Sadržaj sekcija je tek sada na stranici, pa se veza sa # ponovo prati.
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

boot();
