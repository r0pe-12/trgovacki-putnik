// Preslikavanje svijeta (koordinate gradova) na platno. Razmjera je ista po obje ose,
// a y u svijetu raste naviše.

// Gustina piksela platna. Telefoni imaju 3 i više piksela po CSS pikselu; platno
// sa toliko piksela crta se više nego dvostruko sporije, a razlika se ne vidi.
export const MAX_PIXEL_RATIO = 2;

export function pixelRatio(devicePixelRatio, max = MAX_PIXEL_RATIO) {
  const ratio = Number(devicePixelRatio);
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(ratio, max) : 1;
}

// Pravougaonik koji obuhvata tačke uz dati odnos širine i visine.
// Radi i bez tačaka, sa jednom tačkom i kad su sve na istom mjestu.
export function fitView(points, aspect, margin = 0.15) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    xmin = Math.min(xmin, x);
    xmax = Math.max(xmax, x);
    ymin = Math.min(ymin, y);
    ymax = Math.max(ymax, y);
  }
  if (xmin > xmax) {
    xmin = xmax = 0.5;
    ymin = ymax = 0.5;
  }
  const cx = (xmin + xmax) / 2;
  const cy = (ymin + ymax) / 2;
  let width = (xmax - xmin) * (1 + 2 * margin);
  let height = (ymax - ymin) * (1 + 2 * margin);
  if (!(width > 0) && !(height > 0)) height = 1;
  if (width / height < ratio) width = height * ratio;
  else height = width / ratio;
  return {
    xmin: cx - width / 2,
    xmax: cx + width / 2,
    ymin: cy - height / 2,
    ymax: cy + height / 2,
  };
}

export function makeTransform(view, widthPx, heightPx, padPx = 0) {
  const vw = view.xmax - view.xmin;
  const vh = view.ymax - view.ymin;
  const innerW = Math.max(1, widthPx - 2 * padPx);
  const innerH = Math.max(1, heightPx - 2 * padPx);
  let scale = Math.min(innerW / vw, innerH / vh);
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  const cx = (view.xmin + view.xmax) / 2;
  const cy = (view.ymin + view.ymax) / 2;
  const mx = widthPx / 2;
  const my = heightPx / 2;
  return {
    scale,
    toScreen: (x, y) => [mx + (x - cx) * scale, my - (y - cy) * scale],
    toWorld: (px, py) => [cx + (px - mx) / scale, cy - (py - my) / scale],
  };
}
