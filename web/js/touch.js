// Dodir: veličina mete i izbor grada prstom. Čiste funkcije; događaje vežu sekcije.

// Najmanja stranica mete za dodir, u CSS pikselima.
export const TOUCH_TARGET = 44;

export const isCoarse = (pointerType) => pointerType === "touch";

// Poluprečnik u kom se pokazivač računa kao pogodak. Miš zadržava poluprečnik
// sekcije; prst dobija bar polovinu mete, olovka nešto više od miša.
export function hitRadius(pointerType, mouse = 10) {
  if (pointerType === "touch") return Math.max(mouse, TOUCH_TARGET / 2);
  if (pointerType === "pen") return mouse + 4;
  return mouse;
}

// Koliko se prst smije pomjeriti da dodir i dalje bude dodir, a ne prevlačenje.
export function tapSlop(pointerType) {
  return pointerType === "touch" ? 10 : 3;
}

// Dodir na grad istakne njegovu oznaku; drugi dodir na isti grad je skida.
// (Mišem se oznaka vidi na prelazak; prstom prelaska nema.)
export function togglePick(picked, hit) {
  if (hit < 0) return -1;
  return picked === hit ? -1 : hit;
}

// Da li je glavni pokazivač uređaja prst (telefon, tablet).
export function coarsePointer() {
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}
