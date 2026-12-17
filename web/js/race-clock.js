// Sat trke: zajednička mjera rada raste eksponencijalno, 10 puta svake 2 sekunde
// pri brzini 1×. Nema svoj tajmer; sekcija zove advance(dt) iz svoje petlje.

export const RACE_SPEEDS = [0.25, 0.5, 1, 2, 4, 8];

const MAX_DT_MS = 100; // razmak poslije zastoja ili taba u pozadini
const MS_PER_DECADE = 2000;

export function createRaceClock() {
  const clock = {
    logWork: 0,
    work: 1,
    advance(dtMs, speed) {
      const dt = Math.min(Math.max(dtMs, 0), MAX_DT_MS);
      clock.logWork += (dt * speed) / MS_PER_DECADE;
      clock.work = 10 ** clock.logWork;
    },
    reset() {
      clock.logWork = 0;
      clock.work = 1;
    },
    // Sat ne smije ispred koraka koji još nisu stigli: vraća se na zadati rad,
    // ali nikad ispod `floorLog`. Javlja da li je zadržan.
    holdAt(work, floorLog = 0) {
      const limit = Math.max(floorLog, work > 1 ? Math.log10(work) : 0);
      if (clock.logWork <= limit) return false;
      clock.logWork = limit;
      clock.work = 10 ** limit;
      return true;
    },
    // Kazaljka skače na kraj skale.
    finishAt(maxExp) {
      clock.logWork = maxExp;
      clock.work = 10 ** maxExp;
    },
  };
  return clock;
}

// Najmanji cio e ≥ 1 za koji je 10^e ≥ najveći ukupan rad.
export function scaleMaxExp(totals) {
  const top = Math.max(1, ...totals);
  let e = 1;
  while (10 ** e < top) e += 1;
  return e;
}

// Položaj na skali, 0..1.
export function scalePos(work, maxExp) {
  if (!(work > 1)) return 0;
  return Math.min(1, Math.log10(work) / maxExp);
}

// „Do kraja”: položaj kazaljke (log rada) dok skače sa trenutnog rada na kraj skale; t ide 0..1.
export function needleJump(fromLog, maxExp, t) {
  const from = Math.min(fromLog, maxExp);
  return from + (maxExp - from) * Math.min(1, Math.max(0, t));
}

// Na uskoj skali natpis ima svaka druga dekada, računato od posljednje (kraj skale
// je uvijek označen); crtica ostaje na svakoj.
export function tickLabelled(exp, maxExp, sparse) {
  return !sparse || (maxExp - exp) % 2 === 0;
}

// Indeks vrijednosti najbliže x (oznaka na skali najbliža dodiru); −1 bez vrijednosti.
export function nearestIndex(values, x) {
  let best = -1;
  let bestDistance = Infinity;
  values.forEach((value, i) => {
    const distance = Math.abs(value - x);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}
