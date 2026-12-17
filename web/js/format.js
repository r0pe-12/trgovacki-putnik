// Ispis brojeva na stranici: decimalni zarez, razmak U+00A0 između hiljada,
// znak minus U+2212. Svi brojevi na stranici prolaze kroz ovaj modul.

const NBSP = " ";
const MINUS = "−";

function group(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

// Cijeli broj (number se zaokružuje) sa razmakom između hiljada.
export function formatInt(n) {
  const big = typeof n === "bigint" ? n : BigInt(Math.round(n));
  return big < 0n ? MINUS + group((-big).toString()) : group(big.toString());
}

export function formatNum(x, decimals) {
  const fixed = Math.abs(x).toFixed(decimals);
  const [whole, fraction] = fixed.split(".");
  const text = fraction === undefined ? group(whole) : `${group(whole)},${fraction}`;
  // Broj koji se zaokruži na nulu ne nosi znak.
  return x < 0 && Number(fixed) !== 0 ? MINUS + text : text;
}

// Dužina rute: u ravni bez jedinice, na karti u kilometrima.
export function formatLength(x, metric) {
  if (metric === "haversine") return `${formatNum(x, 1)} km`;
  const size = Math.abs(x);
  return formatNum(x, size < 10 ? 3 : size < 100 ? 2 : 1);
}

export function formatPercent(x, decimals = 1, { sign = false } = {}) {
  const text = formatNum(x, decimals);
  const positive = x > 0 && Number(x.toFixed(decimals)) !== 0;
  // Razmak ispred % se ne lomi, da znak ne pređe sam u novi red.
  return `${sign && positive ? "+" : ""}${text}${NBSP}%`;
}

export function formatMs(ms) {
  return ms < 1000 ? `${formatNum(ms, 3)} ms` : `${formatNum(ms / 1000, 2)} s`;
}

// Oblik imenice uz broj: 1 grad, 2 grada, 5 gradova, 21 grad.
export function plural(n, one, few, many) {
  const value = typeof n === "bigint" ? n : BigInt(Math.round(Math.abs(n)));
  const abs = value < 0n ? -value : value;
  const last = Number(abs % 10n);
  const lastTwo = Number(abs % 100n);
  if (last === 1 && lastTwo !== 11) return one;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

const SECONDS_PER_YEAR = 365.25 * 86400;
// Jedinice u genitivu (poslije „oko”): [jedan, dva do četiri, pet i više].
const UNITS = [
  { upTo: 59.5, size: 1, forms: ["sekunde", "sekunde", "sekundi"] },
  { upTo: 59.5 * 60, size: 60, forms: ["minuta", "minuta", "minuta"] },
  { upTo: 23.5 * 3600, size: 3600, forms: ["sata", "sata", "sati"] },
  { upTo: 364.5 * 86400, size: 86400, forms: ["dana", "dana", "dana"] },
  { upTo: Infinity, size: SECONDS_PER_YEAR, forms: ["godine", "godine", "godina"] },
];

// Od ovoliko godina trajanje se više ne ispisuje brojem: niko ga ne čita, a cifre
// iza prvih petnaest su šum računanja sa pokretnim zarezom.
const YEARS_CAP = 1e12;
export const DURATION_BEYOND = "duže od hiljadu milijardi godina";

export function durationIsBeyond(seconds) {
  return !(seconds < YEARS_CAP * SECONDS_PER_YEAR - 0.5 * SECONDS_PER_YEAR);
}

// Približno trajanje riječima; veliki brojevi se svode na dvije značajne cifre.
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "neizmjerno dugo";
  if (seconds < 1) return "manje od sekunde";
  if (durationIsBeyond(seconds)) return DURATION_BEYOND;
  const unit = UNITS.find((candidate) => seconds < candidate.upTo);
  let amount = Math.max(1, Math.round(seconds / unit.size));
  if (amount >= 100) {
    const scale = 10 ** (Math.floor(Math.log10(amount)) - 1);
    amount = Math.round(amount / scale) * scale;
  }
  return `oko ${formatInt(amount)} ${plural(amount, ...unit.forms)}`;
}

// Broj različitih ruta kroz n gradova: (n − 1)! / 2.
export function routeCount(n) {
  if (n <= 3) return 1n;
  let product = 1n;
  for (let k = 2n; k < BigInt(n); k += 1n) product *= k;
  return product / 2n;
}

export function digitCount(big) {
  const text = big.toString();
  return text.startsWith("-") ? text.length - 1 : text.length;
}
