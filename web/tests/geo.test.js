import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { EARTH_RADIUS_KM, haversineKm, legs, makeProjection } from "../js/geo.js";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/haversine.json", import.meta.url), "utf8"),
);
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const BBOX = [18.4335, 41.8524, 20.3552, 43.5479];

test("earth_radius_matches_python", () => {
  assert.equal(EARTH_RADIUS_KM, 6371.0088);
});

test("haversine_matches_tsp_core", () => {
  assert.ok(fixture.pairs.length >= 10);
  for (const { a, b, km } of fixture.pairs) {
    close(haversineKm(a, b), km);
    close(haversineKm(b, a), km);
  }
});

test("same_point_gives_zero", () => {
  assert.equal(haversineKm([42.4415, 19.2621], [42.4415, 19.2621]), 0);
});

test("projection_origin_is_bbox_corner", () => {
  const projection = makeProjection(BBOX);
  assert.deepEqual(projection.toXY(BBOX[1], BBOX[0]), [0, 0]);
  close(projection.lat0, (BBOX[1] + BBOX[3]) / 2);
});

test("projection_scales_longitude_by_cos_lat0", () => {
  const projection = makeProjection(BBOX);
  const [x0, y0] = projection.toXY(42, 19);
  const [x1] = projection.toXY(42, 20);
  const [, y1] = projection.toXY(43, 19);
  close(y1 - y0, 1);
  close(x1 - x0, Math.cos((projection.lat0 * Math.PI) / 180));
});

test("legs_start_and_end_at_city_zero", () => {
  const { cities, route } = fixture;
  const list = legs(route.order, cities);
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((leg) => [leg.from, leg.to]), [[0, 2], [2, 1], [1, 0]]);
  close(list.reduce((sum, leg) => sum + leg.km, 0), route.length);
});

test("legs_rotate_the_order_to_city_zero", () => {
  const list = legs([2, 1, 0], fixture.cities);
  assert.deepEqual(list.map((leg) => [leg.from, leg.to]), [[0, 2], [2, 1], [1, 0]]);
});

test("legs_of_a_single_city_are_empty", () => {
  assert.deepEqual(legs([0], fixture.cities), []);
  assert.deepEqual(legs([], fixture.cities), []);
});

test("legs_of_two_cities_go_there_and_back", () => {
  const list = legs([0, 1], fixture.cities);
  assert.deepEqual(list.map((leg) => [leg.from, leg.to]), [[0, 1], [1, 0]]);
});
