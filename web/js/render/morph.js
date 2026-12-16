// Morf rute: dvije zatvorene izlomljene linije svode se na isti broj tačaka,
// uparuju se tako da se linija što manje pomjera, pa se tačke linearno pretapaju.

// Zatvorena izlomljena linija → k tačaka jednako razmaknutih po dužini (prva je points[0]).
export function resample(points, k) {
  const n = points.length;
  if (n === 0 || !(k > 0)) return [];
  const lengths = new Array(n);
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    lengths[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
    total += lengths[i];
  }
  if (!(total > 0)) return Array.from({ length: k }, () => [points[0][0], points[0][1]]);
  const out = new Array(k);
  let seg = 0;
  let before = 0; // dužina do početka tekuće duži
  for (let i = 0; i < k; i += 1) {
    const target = (total * i) / k;
    while (seg < n - 1 && target >= before + lengths[seg]) {
      before += lengths[seg];
      seg += 1;
    }
    const a = points[seg];
    const b = points[(seg + 1) % n];
    const u = lengths[seg] > 0 ? Math.min(1, (target - before) / lengths[seg]) : 0;
    out[i] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  return out;
}

// → { from, to } iste dužine k; `to` je zarotiran i po potrebi obrnut tako da je
// zbir kvadrata rastojanja uparenih tačaka najmanji.
export function pairRoutes(fromPoints, toPoints, k = 128) {
  const from = resample(fromPoints, k);
  const target = resample(toPoints, k);
  if (from.length === 0 || target.length === 0) {
    const only = from.length ? from : target;
    return { from: only, to: only };
  }
  let best = Infinity;
  let bestShift = 0;
  let bestDir = 1;
  for (const dir of [1, -1]) {
    for (let shift = 0; shift < k; shift += 1) {
      let sum = 0;
      for (let i = 0; i < k && sum < best; i += 1) {
        const p = from[i];
        const q = target[(((shift + dir * i) % k) + k) % k];
        sum += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      }
      if (sum < best) {
        best = sum;
        bestShift = shift;
        bestDir = dir;
      }
    }
  }
  const to = from.map((_, i) => target[(((bestShift + bestDir * i) % k) + k) % k]);
  return { from, to };
}

// Broj tačaka za morf rute kroz n gradova: više gradova traži gušću liniju,
// da se uglovi ne sijeku; gornja granica drži uparivanje (k² poređenja) kratkim.
export function morphSamples(n) {
  return Math.min(512, Math.max(128, 8 * n));
}

// Tačke za crtanje u trenutku t (0 je stara ruta, 1 nova).
export function lerpRoute(pair, t) {
  if (t <= 0) return pair.from;
  if (t >= 1) return pair.to;
  return pair.from.map((p, i) => {
    const q = pair.to[i];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  });
}
