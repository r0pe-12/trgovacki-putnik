// Gdje na platnu stoje oznake gradova i značke, da ne prekriju gradove ni jedna
// drugu. Čiste funkcije nad koordinatama ekrana; pravougaonik je [x0, y0, x1, y1].

const DOT = 7; // polovina stranice pravougaonika oko tačke grada
const RING = 10; // isto, kad se računa i krug oko istaknutog grada
const SIZES = { small: { size: 11, char: 7.2 }, big: { size: 14, char: 8.4 } };
const BADGE = { char: 7.8, pad: 18, height: 26, gap: 4 };

export function overlapArea(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}

const around = ([x, y], r) => [x - r, y - r, x + r, y + r];

// Mjesta oznake oko grada, redom kojim se probaju: gore desno je uobičajeno.
function candidates([x, y], width, size) {
  const cap = Math.round(size * 0.72); // visina cifre iznad osnovne linije
  const spots = [
    [x + 10, y - 8, "left"],
    [x + 10, y + 8 + cap, "left"],
    [x - 10, y - 8, "right"],
    [x - 10, y + 8 + cap, "right"],
    [x + 12, y + cap / 2, "left"],
    [x - 12, y + cap / 2, "right"],
    [x, y - 12, "center"],
    [x, y + 12 + cap, "center"],
  ];
  return spots.map(([tx, ty, align]) => {
    const x0 = align === "left" ? tx : align === "right" ? tx - width : tx - width / 2;
    return { x: tx, y: ty, align, box: [x0, ty - size + 1, x0 + width, ty + 3] };
  });
}

// Oznaka svakog grada: { x, y, align, box }; tekst se crta od (x, y) na osnovnoj
// liniji. Bira se prvo mjesto koje ne prekriva drugi grad ni već postavljenu oznaku.
export function placeLabels(screens, texts, { big = false } = {}) {
  const { size, char } = big ? SIZES.big : SIZES.small;
  const dots = screens.map((point) => around(point, DOT));
  const options = screens.map((point, i) => candidates(point, String(texts[i] ?? i).length * char, size));
  const placed = options.map((list) => list[0]);
  // Dva prolaza: u drugom svaka oznaka vidi i one koje su postavljene poslije nje.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < screens.length; i += 1) {
      let best = null;
      let bestCost = Infinity;
      for (const option of options[i]) {
        let cost = 0;
        for (let j = 0; j < screens.length && cost < bestCost; j += 1) {
          if (j === i) continue;
          cost += overlapArea(option.box, dots[j]);
          if (pass > 0 || j < i) cost += overlapArea(option.box, placed[j].box);
        }
        if (cost < bestCost) {
          best = option;
          bestCost = cost;
          if (cost === 0) break;
        }
      }
      placed[i] = best;
    }
  }
  return placed;
}

// Pravougaonici koje značka treba da zaobiđe: gradovi (sa krugom) i njihove oznake.
export function obstacles(screens, texts, { big = false, labels = true } = {}) {
  const rects = screens.map((point) => around(point, RING));
  if (labels) for (const label of placeLabels(screens, texts, { big })) rects.push(label.box);
  return rects;
}

// Širina i visina značke sa datim tekstom (kako je crta stage.badge).
export function badgeSize(text) {
  return [Math.ceil(String(text).length * BADGE.char) + BADGE.pad, BADGE.height];
}

export function badgeRect([x, y], [w, h], gap = 0) {
  return [x - w / 2 - gap, y - h / 2 - gap, x + w / 2 + gap, y + h / 2 + gap];
}

// Sredina značke: što bliže tački `anchor`, a da ne prekrije nijedan pravougaonik
// iz `avoid` i ostane unutar `bounds`. Kad slobodnog mjesta nema, najmanje prekrivanje.
export function placeBadge(anchor, size, avoid, bounds) {
  const [w, h] = size;
  const clamp = ([x, y]) => [
    Math.min(Math.max(x, bounds[0] + w / 2), Math.max(bounds[0] + w / 2, bounds[2] - w / 2)),
    Math.min(Math.max(y, bounds[1] + h / 2), Math.max(bounds[1] + h / 2, bounds[3] - h / 2)),
  ];
  const cost = (centre) => {
    const rect = badgeRect(centre, size, BADGE.gap);
    let total = 0;
    for (const other of avoid) total += overlapArea(rect, other);
    return total;
  };
  let best = clamp(anchor);
  let bestCost = cost(best);
  if (bestCost === 0) return best;
  // Značka je šira nego viša, pa se vodoravno pomjera dvostruko dalje nego uspravno.
  for (const radius of [16, 26, 38, 52, 68, 86, 106, 130]) {
    for (let k = 0; k < 12; k += 1) {
      const angle = (k * Math.PI) / 6;
      const at = clamp([anchor[0] + Math.cos(angle) * radius * 2, anchor[1] + Math.sin(angle) * radius]);
      const c = cost(at);
      if (c < bestCost) {
        best = at;
        bestCost = c;
      }
    }
    if (bestCost === 0) return best;
  }
  return best;
}
