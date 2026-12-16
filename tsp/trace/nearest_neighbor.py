"""Najbliži susjed kao generator koraka.

Rad (`work`): jedno čitanje udaljenosti za svakog kandidata.
"""

from collections.abc import Iterator
from typing import Any

from tsp.algorithms.nearest_neighbor import check_start
from tsp.core import Instance, make_tour, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
    start: int = 0,
) -> Iterator[dict[str, Any]]:
    """Koraci `consider` i `extend`, na kraju `done`."""
    full = check_detail(detail)
    check_start(instance, start)
    return _steps(instance, full, Sampler(minor_budget), Sampler(key_budget), start)


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler, start: int
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L7",
            "work": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    work = 0
    visited = [False] * n
    visited[start] = True
    order = [start]
    current = start
    for _ in range(n - 1):
        row = dist[current]
        best = -1
        best_dist = 0.0
        for city in range(n):
            if not visited[city]:
                work += 1
                if best < 0 or row[city] < best_dist:
                    best = city
                    best_dist = row[city]
        if full or minor.take():
            yield {
                "type": "consider",
                "line": "L4",
                "work": work,
                "current": current,
                "candidates": [[c, row[c]] for c in range(n) if not visited[c]],
            }
        visited[best] = True
        order.append(best)
        current = best
        if full or key.take():
            yield {
                "type": "extend",
                "line": "L6",
                "work": work,
                "path": list(order),
                "added": best,
            }
    tour = make_tour(instance, order)
    yield {
        "type": "done",
        "line": "L7",
        "work": work,
        "order": list(tour.order),
        "length": tour.length,
    }
