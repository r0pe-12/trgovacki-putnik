"""Gruba sila kao generator koraka.

Rad (`work`): n čitanja udaljenosti po provjerenoj ruti. Brojač `routes` je broj
provjerenih ruta.
"""

import itertools
import math
from collections.abc import Iterator
from typing import Any

from tsp.core import EPS_IMPROVE, Instance, make_tour, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
) -> Iterator[dict[str, Any]]:
    """Koraci `try` i `improve`, na kraju `done`."""
    full = check_detail(detail)
    # Broj ruta je poznat unaprijed: (n−1)!/2.
    total = math.factorial(max(instance.n - 1, 0)) // 2
    return _steps(instance, full, Sampler(minor_budget, total), Sampler(key_budget))


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L7",
            "work": 0,
            "routes": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    work = 0
    routes = 0
    best: tuple[int, ...] = ()
    best_length = math.inf
    for perm in itertools.permutations(range(1, n)):
        if perm[0] > perm[-1]:
            continue
        length = 0.0
        prev = 0
        for city in perm:
            length += dist[prev][city]
            prev = city
        length += dist[prev][0]
        work += n
        routes += 1
        if full or minor.take():
            yield {
                "type": "try",
                "line": "L4",
                "work": work,
                "routes": routes,
                "order": [0, *perm],
                "length": length,
            }
        if length < best_length - EPS_IMPROVE:
            best = perm
            best_length = length
            if full or key.take():
                yield {
                    "type": "improve",
                    "line": "L6",
                    "work": work,
                    "routes": routes,
                    "order": [0, *perm],
                    "length": length,
                }
    tour = make_tour(instance, (0, *best))
    yield {
        "type": "done",
        "line": "L7",
        "work": work,
        "routes": routes,
        "order": list(tour.order),
        "length": tour.length,
    }
