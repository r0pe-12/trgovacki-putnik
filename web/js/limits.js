// Granice broja gradova po algoritmu. Jedino mjesto na stranici gdje stoje.
//
// max       najveći n za koji se algoritam pokreće u browseru (na sporijem uređaju
//           manje: maxCities)
// fullUpTo  do kog n se javlja svaki korak ("full"); iznad toga uzorak ("summary")
// model     kako vrijeme raste sa n, za procjenu iznad granice
// ref       izmjereno vrijeme solve() na granici: Chrome 159, Apple M5 Pro, 16. 12. 2026.
//           (benchmarks/browser/README.md); za grananje i ograničavanje medijana i
//           najgori od 20 rasporeda
import { digitCount, DURATION_BEYOND, durationIsBeyond, formatDuration, formatInt, plural, routeCount } from "./format.js";

export const MAX_CITIES = 200;

// Najviše koraka koje motor javi u sažetom režimu: sporednih (npr. stanja
// Held-Karpa) i ključnih. Iznad toga stiže uzorak koraka.
export const STEP_BUDGET = { minor: 40000, key: 10000 };

export const LIMITS = {
  brute_force: { max: 11, fullUpTo: 7, model: "factorial", ref: { n: 11, seconds: 0.72 } },
  branch_and_bound: { max: 14, fullUpTo: 9, model: "bnb", ref: { n: 14, lo: 0.097, hi: 1.89 } },
  held_karp: { max: 19, fullUpTo: 7, model: "held_karp", ref: { n: 19, seconds: 2.15 } },
  ant_colony: { max: 60, fullUpTo: 60, model: "quadratic", ref: { n: 60, seconds: 0.3 } },
  simulated_annealing: { max: 200, fullUpTo: 7, model: "quadratic", ref: { n: 200, seconds: 0.68 } },
  two_opt: { max: 200, fullUpTo: 30, model: "quadratic", ref: { n: 200, seconds: 0.011 } },
  cheapest_insertion: { max: 200, fullUpTo: 30, model: "quadratic", ref: { n: 200, seconds: 0.014 } },
  nearest_neighbor: { max: 200, fullUpTo: 200, model: "quadratic", ref: { n: 200, seconds: 0.00075 } },
  mst_approx: { max: 200, fullUpTo: 200, model: "quadratic", ref: { n: 200, seconds: 0.00162 } },
};

// Najmanji broj gradova za koji Held-Karp ima više stanja nego što staje u
// budžet koraka: od njega stiže uzorak stanja, a ne sva.
export function heldKarpSampledFrom() {
  let n = 2;
  while ((n - 1) * 2 ** (n - 2) <= STEP_BUDGET.minor) n += 1;
  return n;
}

// ── Brzina uređaja ───────────────────────────────────────────────────────────
// Granice u tabeli važe za računar na kom su mjerene i, uz rezervu, za tri puta
// sporiji. Telefon može biti i sporiji od toga, pa se poslije učitavanja Pythona
// jednom izmjeri mali Held-Karp (nit motora, worker.js) i uporedi sa istim
// mjerenjem na referentnom računaru. Količnik je faktor uređaja: njime se množe
// procjene trajanja, a granica algoritma se spušta dok procjena na granici ne
// stane u DEVICE_BUDGET_S.
//
// refMs: prosjek solve() za random_instance(13, 1), isti Chrome i računar kao u
// tabeli; izmjereno 17. 12. 2026. (15,7 ms uz Held-Karp 19 za 1,96 s, svedeno na 2,15 s).
export const CALIBRATION = { algo: "held_karp", n: 13, seed: 1, minTotalMs: 60, refMs: 16.5 };
export const DEVICE_BUDGET_S = 10;
const SLOW_FROM = 1.5; // ispod ovoga je razlika u okviru šuma mjerenja
const MIN_CITIES = 5;

let factor = 1;
let measured = false;

export function deviceFactor() {
  return factor;
}

export function setDeviceFactor(value) {
  factor = Number.isFinite(value) && value >= SLOW_FROM ? value : 1;
  return factor;
}

export function resetDeviceFactor() {
  factor = 1;
  measured = false;
}

// Upisuje izmjereno vrijeme kalibracije (ms) i vraća faktor. Od više mjerenja
// važi najbrže: sporije je moglo biti ometeno učitavanjem stranice.
export function noteCalibration(ms) {
  if (!(Number.isFinite(ms) && ms > 0)) return factor;
  const next = Math.max(1, ms / CALIBRATION.refMs);
  if (!measured || next < factor) setDeviceFactor(next);
  measured = true;
  return factor;
}

// Najveći broj gradova za algoritam na ovom uređaju.
export function maxCities(algo) {
  const { max, model } = LIMITS[algo];
  let n = max;
  while (n > MIN_CITIES && estimateSeconds(algo, n).hi > DEVICE_BUDGET_S) n -= 1;
  // Kvadratni rast je blag, pa granica ide na okruglu desetinu.
  if (n < max && model === "quadratic") n = Math.max(MIN_CITIES, Math.floor(n / 10) * 10);
  return n;
}

export function canRun(algo, n) {
  return n <= maxCities(algo);
}

export function detailFor(algo, n) {
  return n <= LIMITS[algo].fullUpTo ? "full" : "summary";
}

// n! / m!, za n ispod m recipročno.
function factorialRatio(n, m) {
  let ratio = 1;
  for (let k = Math.min(n, m) + 1; k <= Math.max(n, m); k += 1) ratio *= k;
  return n >= m ? ratio : 1 / ratio;
}

// Procjena trajanja solve() u browseru na ovom uređaju, u sekundama.
export function estimateSeconds(algo, n) {
  const { model, ref } = LIMITS[algo];
  if (model === "bnb") {
    const growth = 3 ** (n - ref.n) * factor;
    return { lo: ref.lo * growth, hi: ref.hi * growth };
  }
  let growth;
  if (model === "factorial") growth = factorialRatio(n, ref.n);
  else if (model === "held_karp") growth = (n * n * 2 ** n) / (ref.n * ref.n * 2 ** ref.n);
  else growth = (n / ref.n) ** 2;
  const seconds = ref.seconds * growth * factor;
  return { lo: seconds, hi: seconds };
}

const cities = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
const bare = (seconds) => formatDuration(seconds).replace(/^oko /, "");
// Broj sa više cifara od ovoga ne ispisuje se cio: kaže se koliko cifara ima, kao
// na ljestvici u sekciji Problem. 24 cifre ima broj ruta za 25 gradova.
const READABLE_DIGITS = 24;
const digitsText = (big) => {
  const digits = digitCount(big);
  return `${formatInt(digits)} ${plural(digits, "cifrom", "cifre", "cifara")}`;
};

// Tekst za algoritam koji je isključen jer je gradova više od njegove granice.
export function exclusionMessage(algo, title, n) {
  const max = maxCities(algo);
  const { lo, hi } = estimateSeconds(algo, n);
  // Procjena je pomnožena faktorom uređaja, pa se na sporijem uređaju tako i kaže.
  const slow = factor > 1;
  const where = slow ? "Na ovom uređaju" : "U browseru";
  let detail;
  if (algo === "brute_force") {
    const routes = routeCount(n);
    detail =
      digitCount(routes) > READABLE_DIGITS
        ? `Za ${cities(n)} ruta ima toliko da se njihov broj piše sa ${digitsText(routes)}. ` +
          `${where} bi provjera trajala ${formatDuration(lo)}.`
        : `Za ${cities(n)} morala bi provjeriti ${formatInt(routes)} ` +
          `${plural(routes, "rutu", "rute", "ruta")}. ${where} bi to trajalo ${formatDuration(lo)}.`;
  } else if (algo === "held_karp") {
    const cells = BigInt(n) * 2n ** BigInt(n);
    detail =
      (digitCount(cells) > READABLE_DIGITS
        ? `Za ${cities(n)} tabela ima toliko polja da se njihov broj piše sa ${digitsText(cells)}. `
        : `Za ${cities(n)} tabela ima ${formatInt(cells)} ${plural(cells, "polje", "polja", "polja")}. `) +
      `${where} bi računanje trajalo ${formatDuration(lo)}.`;
  } else if (algo === "branch_and_bound") {
    const here = `za ${cities(n)}${slow ? " na ovom uređaju" : ""}`;
    let span = `između ${bare(lo)} i ${bare(hi)}`;
    if (durationIsBeyond(lo)) span = DURATION_BEYOND;
    else if (durationIsBeyond(hi)) span = `najmanje ${bare(lo)}`;
    detail = `Vrijeme jako zavisi od rasporeda gradova: ${here} ${span}.`;
  } else {
    // Mravi iznad svoje granice iz tabele: prikaz više nije čitljiv. Inače je granicu
    // spustila brzina uređaja, pa je razlog samo trajanje.
    const reason =
      n > LIMITS[algo].max && algo === "ant_colony"
        ? "a prikaz koraka ne bi bio čitljiv."
        : `a granica je ${DEVICE_BUDGET_S} sekundi po pokretanju.`;
    detail = `Za ${cities(n)} računanje bi${slow ? " na ovom uređaju" : ""} trajalo ${formatDuration(lo)}, ${reason}`;
  }
  return {
    title: `${max < LIMITS[algo].max ? "Granica na ovom uređaju" : "Granica"}: ${title}, najviše ${cities(max)}.`,
    detail,
    hint: `Smanji broj gradova na ${max} da ga uključiš.`,
  };
}
