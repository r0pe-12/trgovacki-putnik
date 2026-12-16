// Sekcija „Kraj”: konačna ruta iz uvoda, veze i spisak literature.

import { REPO_URL } from "../config.js";
import { renderSourceList } from "../content.js";
import { formatInt, plural } from "../format.js";
import { createRouteView, el, icon, introFrame, loadIntroData, readout, routeLengthText, SWAP_MS } from "./intro.js";

const CARD_WIDTH = 500;

export async function mount(section, app) {
  const body = section.querySelector(".section-body") ?? section;
  section.querySelector(".section-head")?.classList.add("visually-hidden");

  let data = null;
  try {
    data = await loadIntroData();
  } catch (error) {
    console.error("intro-steps.json se nije učitao", error);
  }

  const lead = el("p", "outro-lead");
  const tail = "Sve što si vidio računa isti Python paket koji radi i u terminalu. Kod, testovi i mjerenja su u repozitoriju.";
  if (data) {
    const count = data.swaps.length;
    lead.textContent = `Ovo je ruta sa početka stranice poslije ${formatInt(count)} ${plural(count, "zamjene", "zamjene", "zamjena")}: dužina je pala sa ${routeLengthText(data.initial_length)} na ${routeLengthText(data.final_length)}. ${tail}`;
  } else {
    lead.textContent = tail;
  }

  const actions = el("div", "hero-actions");
  if (REPO_URL) {
    const repo = el("a", "btn-primary", icon("arrow-up-right"), "GitHub repozitorijum");
    repo.href = REPO_URL;
    repo.rel = "noopener";
    actions.append(repo);
  }
  const back = el("a", REPO_URL ? "btn-secondary" : "btn-primary", "Nazad u laboratoriju");
  back.href = "#laboratorija";
  actions.append(back);

  const card = el("div", "cartouche outro-card",
    el("p", "eyebrow", "07 / 07 · Kraj"),
    el("h2", "outro-title", "Isti gradovi, pet puta kraća ruta"),
    lead,
    actions,
    el("p", "eyebrow outro-tools-title", "Izvori i alati"),
    el("p", "outro-tools", "Obris: Natural Earth. Gradovi: OpenStreetMap. Instance za mjerenje: TSPLIB. Python u browseru: Pyodide. Stranica radi i bez interneta, jer su Pyodide i fontovi u repozitoriju."));
  const canvas = el("canvas", "route-canvas");
  canvas.setAttribute("aria-hidden", "true");
  const inner = el("div", "hero-inner", card);
  const stage = el("div", "hero outro-stage", canvas, inner);
  body.append(stage);

  if (app.content?.sources) {
    body.append(el("div", "outro-lit", el("p", "eyebrow", "Literatura"), renderSourceList(app.content)));
  }

  if (!data) return;
  const count = data.swaps.length;
  const read = readout(["2-opt · zamjena", "Dužina rute"]);
  read.values[0].textContent = `${formatInt(count)} / ${formatInt(count)}`;
  read.values[1].textContent = routeLengthText(data.final_length);
  inner.append(read.root);

  // Ruta stoji desno od kartuše i iznad očitavanja.
  const view = createRouteView(canvas, {
    data,
    lineWidth: 2,
    area(w, h) {
      const gutter = Math.max(64, (w - 1440) / 2 + 64);
      const x = Math.max(w * 0.42, gutter + CARD_WIDTH + 48);
      return { x, y: 64, w: Math.max(1, w - gutter - x), h: Math.max(1, h - 64 - 130) };
    },
  });
  view.draw(introFrame(data, data.swaps.length * SWAP_MS));
}
