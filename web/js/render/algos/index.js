// Moduli za crtanje po imenu algoritma.

import bruteForce from "./brute_force.js";
import heldKarp from "./held_karp.js";
import nearestNeighbor from "./nearest_neighbor.js";
import twoOpt from "./two_opt.js";

export const MODULES = Object.fromEntries(
  [bruteForce, heldKarp, nearestNeighbor, twoOpt].map((module) => [module.name, module]),
);

export function moduleFor(name) {
  return Object.hasOwn(MODULES, name) ? MODULES[name] : null;
}
