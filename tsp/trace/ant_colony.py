"""Kolonija mrava kao generator koraka.

Rad (`work`): čitanja udaljenosti za rutu najbližeg susjeda i njenu dužinu i
n(n−1)/2 za matricu blizine; u svakoj iteraciji n(n−1)/2 čitanja feromona za
težine grana, zatim po mravu jedno čitanje težine za svakog kandidata pri svakom
izboru (ukupno n(n−1)/2) i n čitanja za dužinu rute. Brojač: `iteration`.
"""

import math
import random
from collections.abc import Iterator
from typing import Any

from tsp.algorithms.ant_colony import (
    build_order,
    check_params,
    closeness,
    edge_weights,
    update_pheromone,
)
from tsp.algorithms.nearest_neighbor import nearest_neighbor_order
from tsp.core import EPS_DIST, EPS_IMPROVE, Instance, make_tour, tour_length, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
    seed: int = 0,
    ants: int | None = None,
    iterations: int = 100,
    rho: float = 0.5,
    pheromone_weight: float = 1.0,
    distance_weight: float = 3.0,
) -> Iterator[dict[str, Any]]:
    """Koraci `improve` i `iteration`, na kraju `done`."""
    full = check_detail(detail)
    check_params(ants, iterations, rho, pheromone_weight, distance_weight)
    count = min(instance.n, 20) if ants is None else ants
    return _steps(
        instance,
        full,
        Sampler(key_budget),
        seed,
        count,
        iterations,
        rho,
        pheromone_weight,
        distance_weight,
    )


def _steps(
    instance: Instance,
    full: bool,
    key: Sampler,
    seed: int,
    count: int,
    iterations: int,
    rho: float,
    pheromone_weight: float,
    distance_weight: float,
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L9",
            "work": 0,
            "iteration": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    pairs = n * (n - 1) // 2
    rng = random.Random(seed)
    best_order = nearest_neighbor_order(instance, 0)
    work = pairs + n
    iteration = 0
    if iterations > 0:
        initial = count / max(tour_length(instance, best_order), EPS_DIST)
        pheromone = [[initial] * n for _ in range(n)]
        near = closeness(instance, distance_weight)
        work += pairs
        best_length = math.inf
    for _ in range(iterations):
        iteration += 1
        weights = edge_weights(pheromone, near, pheromone_weight)
        tours: list[tuple[list[int], float]] = []
        iter_best = 0
        for ant in range(count):
            order = build_order(weights, rng)
            tours.append((order, tour_length(instance, order)))
            if tours[ant][1] < tours[iter_best][1]:
                iter_best = ant
        work += pairs + count * (pairs + n)
        iter_order, iter_length = tours[iter_best]
        if iter_length < best_length - EPS_IMPROVE:
            best_order = iter_order
            best_length = iter_length
            if full or key.take():
                yield {
                    "type": "improve",
                    "line": "L6",
                    "work": work,
                    "iteration": iteration,
                    "order": list(best_order),
                    "length": best_length,
                }
        update_pheromone(pheromone, tours, rho)
        if full or key.take():
            yield {
                "type": "iteration",
                "line": "L8",
                "work": work,
                "iteration": iteration,
                "pheromone": [list(row) for row in pheromone],
                "iter_order": list(iter_order),
                "iter_length": iter_length,
                "best_order": list(best_order),
                "best_length": best_length,
            }
    tour = make_tour(instance, best_order)
    yield {
        "type": "done",
        "line": "L9",
        "work": work,
        "iteration": iteration,
        "order": list(tour.order),
        "length": tour.length,
    }
