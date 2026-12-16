// Moduli za crtanje po imenu algoritma.

import antColony from "./ant_colony.js";
import branchAndBound from "./branch_and_bound.js";
import bruteForce from "./brute_force.js";
import cheapestInsertion from "./cheapest_insertion.js";
import heldKarp from "./held_karp.js";
import mstApprox from "./mst_approx.js";
import nearestNeighbor from "./nearest_neighbor.js";
import simulatedAnnealing from "./simulated_annealing.js";
import twoOpt from "./two_opt.js";

export const MODULES = Object.fromEntries(
  [
    bruteForce,
    heldKarp,
    branchAndBound,
    mstApprox,
    nearestNeighbor,
    cheapestInsertion,
    twoOpt,
    simulatedAnnealing,
    antColony,
  ].map((module) => [module.name, module]),
);

export function moduleFor(name) {
  return Object.hasOwn(MODULES, name) ? MODULES[name] : null;
}
