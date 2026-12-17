// Ulaz stranice: tema, podaci, motor (poslije događaja load) i montiranje sekcija.

import { loadContent } from "./content.js";
import { createEngine } from "./engine/bridge.js";
import { noteCalibration, setDeviceFactor } from "./limits.js";
import { motion } from "./motion.js";
import { initNav } from "./nav.js";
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

async function boot() {
  initTheme();
  initNav();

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
    // Brzina uređaja: nit izmjeri mali zadatak čim se Python učita, a granice broja
    // gradova se prilagode prije nego što sekcije saznaju da je motor spreman.
    // ?uredjaj=6 zadaje faktor ručno (provjera granica sporog telefona na računaru).
    const forced = Number(new URLSearchParams(location.search).get("uredjaj"));
    app.engine = createEngine({
      workerUrl: new URL("./engine/worker.js", import.meta.url),
      onReady(info) {
        if (forced > 0) setDeviceFactor(forced);
        else noteCalibration(info.calibrationMs);
      },
    });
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
