// Granice broja gradova po algoritmu. Jedino mjesto na stranici gdje stoje.
//
// max       najveći n za koji se algoritam pokreće u browseru
// fullUpTo  do kog n se javlja svaki korak ("full"); iznad toga uzorak ("summary")
// model     kako vrijeme raste sa n, za procjenu iznad granice
// ref       izmjereno vrijeme solve() na granici: Chrome 159, Apple M5 Pro, 16. 12. 2026.
//           (benchmarks/browser/README.md); za grananje i ograničavanje medijana i
//           najgori od 20 rasporeda
import { formatDuration, formatInt, plural, routeCount } from "./format.js";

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

export function canRun(algo, n) {
  return n <= LIMITS[algo].max;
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

// Procjena trajanja solve() u browseru, u sekundama.
export function estimateSeconds(algo, n) {
  const { model, ref } = LIMITS[algo];
  if (model === "bnb") {
    const factor = 3 ** (n - ref.n);
    return { lo: ref.lo * factor, hi: ref.hi * factor };
  }
  let factor;
  if (model === "factorial") factor = factorialRatio(n, ref.n);
  else if (model === "held_karp") factor = (n * n * 2 ** n) / (ref.n * ref.n * 2 ** ref.n);
  else factor = (n / ref.n) ** 2;
  const seconds = ref.seconds * factor;
  return { lo: seconds, hi: seconds };
}

const cities = (n) => `${formatInt(n)} ${plural(n, "grad", "grada", "gradova")}`;
const bare = (seconds) => formatDuration(seconds).replace(/^oko /, "");

// Tekst za algoritam koji je isključen jer je gradova više od njegove granice.
export function exclusionMessage(algo, title, n) {
  const { max } = LIMITS[algo];
  const { lo, hi } = estimateSeconds(algo, n);
  let detail;
  if (algo === "brute_force") {
    const routes = routeCount(n);
    detail =
      `Za ${cities(n)} morala bi provjeriti ${formatInt(routes)} ` +
      `${plural(routes, "rutu", "rute", "ruta")}. U browseru bi to trajalo ${formatDuration(lo)}.`;
  } else if (algo === "held_karp") {
    const cells = BigInt(n) * 2n ** BigInt(n);
    detail =
      `Za ${cities(n)} tabela ima ${formatInt(cells)} ${plural(cells, "polje", "polja", "polja")}. ` +
      `U browseru bi računanje trajalo ${formatDuration(lo)}.`;
  } else if (algo === "branch_and_bound") {
    detail =
      `Vrijeme jako zavisi od rasporeda gradova: za ${cities(n)} između ${bare(lo)} i ${bare(hi)}.`;
  } else {
    detail =
      `Za ${cities(n)} računanje bi trajalo ${formatDuration(lo)}, ` +
      "a prikaz koraka ne bi bio čitljiv.";
  }
  return {
    title: `Granica: ${title}, najviše ${cities(max)}.`,
    detail,
    hint: `Smanji broj gradova na ${max} da ga uključiš.`,
  };
}
