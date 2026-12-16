// Geografija za mapu: udaljenost po velikom krugu, projekcija i dionice rute.

// Srednji poluprečnik Zemlje u kilometrima (isti kao u tsp.core).
export const EARTH_RADIUS_KM = 6371.0088;

const rad = (degrees) => (degrees * Math.PI) / 180;

// a, b: [širina, dužina] u stepenima; rezultat u kilometrima. Ista formula kao tsp.core.
export function haversineKm(a, b) {
  const lat1 = rad(a[0]);
  const lon1 = rad(a[1]);
  const lat2 = rad(b[0]);
  const lon2 = rad(b[1]);
  let h =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  // Zaokruživanje može izbaciti h iz [0, 1], pa asin ne bi bio definisan.
  h = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// Ravnougaona projekcija sa ispravkom po širini. bbox: [lonMin, latMin, lonMax, latMax].
// Jedinica je stepen širine; y raste ka sjeveru.
export function makeProjection(bbox) {
  const [lonMin, latMin, , latMax] = bbox;
  const lat0 = (latMin + latMax) / 2;
  const k = Math.cos(rad(lat0));
  return {
    lat0,
    toXY: (lat, lon) => [(lon - lonMin) * k, lat - latMin],
  };
}

// Dionice zatvorene rute, počev od grada 0: [{ from, to, km }].
// cities: [{ lat, lon }]; order: redosljed indeksa (bilo koja rotacija ciklusa).
export function legs(order, cities) {
  if (order.length < 2) return [];
  const at = Math.max(0, order.indexOf(0));
  const cycle = [...order.slice(at), ...order.slice(0, at)];
  const place = (i) => [cities[i].lat, cities[i].lon];
  return cycle.map((from, i) => {
    const to = cycle[(i + 1) % cycle.length];
    return { from, to, km: haversineKm(place(from), place(to)) };
  });
}
