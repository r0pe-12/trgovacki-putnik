"""Held-Karp kao generator koraka.

Rad (`work`): jedan prelaz dinamičkog programiranja (uključujući početna stanja i
zatvaranje rute) i jedno čitanje prethodnika pri rekonstrukciji. Brojač `states`
je broj riješenih stanja (podskup, krajnji grad).
"""

import itertools
import math
from array import array
from collections.abc import Iterator
from typing import Any

from tsp.core import Instance, make_tour, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
) -> Iterator[dict[str, Any]]:
    """Koraci `level`, `subset` i `reconstruct`, na kraju `done`."""
    full = check_detail(detail)
    n = instance.n
    # Broj stanja je poznat unaprijed: (n−1)·2^(n−2).
    total = (n - 1) << (n - 2) if n >= 2 else 0
    return _steps(instance, full, Sampler(minor_budget, total), Sampler(key_budget))


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L9",
            "work": 0,
            "states": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    work = 0
    states = 0
    cost = array("d", [math.inf]) * (n << n)
    prev = array("b", [-1]) * (n << n)
    if full or key.take():
        yield {"type": "level", "line": "L1", "work": work, "states": states, "size": 1}
    for j in range(1, n):
        mask = 1 | 1 << j
        cost[mask * n + j] = dist[0][j]
        prev[mask * n + j] = 0
        work += 1
        states += 1
        if full or minor.take():
            yield {
                "type": "subset",
                "line": "L1",
                "work": work,
                "states": states,
                "mask": mask,
                "end": j,
                "cost": dist[0][j],
            }
    for size in range(2, n):
        if full or key.take():
            yield {"type": "level", "line": "L2", "work": work, "states": states, "size": size}
        for subset in itertools.combinations(range(1, n), size):
            mask = 1
            for city in subset:
                mask |= 1 << city
            for j in subset:
                base = (mask ^ (1 << j)) * n
                best = math.inf
                best_k = -1
                for k in subset:
                    if k != j:
                        candidate = cost[base + k] + dist[k][j]
                        if candidate < best:
                            best = candidate
                            best_k = k
                cost[mask * n + j] = best
                prev[mask * n + j] = best_k
                work += size - 1
                states += 1
                if full or minor.take():
                    yield {
                        "type": "subset",
                        "line": "L5",
                        "work": work,
                        "states": states,
                        "mask": mask,
                        "end": j,
                        "cost": best,
                    }
    full_mask = (1 << n) - 1
    best = math.inf
    last = -1
    for j in range(1, n):
        candidate = cost[full_mask * n + j] + dist[j][0]
        if candidate < best:
            best = candidate
            last = j
    work += n - 1
    # Rekonstrukcija ide unazad: prvo grana kojom se ruta vraća u grad 0.
    path: list[int] = []
    mask = full_mask
    j = last
    after = 0
    while j != 0:
        path.insert(0, j)
        if full or key.take():
            yield {
                "type": "reconstruct",
                "line": "L8",
                "work": work,
                "states": states,
                "edge": [j, after],
                "path": list(path),
            }
        k = prev[mask * n + j]
        work += 1
        mask ^= 1 << j
        after = j
        j = k
    path.insert(0, 0)
    if full or key.take():
        yield {
            "type": "reconstruct",
            "line": "L8",
            "work": work,
            "states": states,
            "edge": [0, after],
            "path": list(path),
        }
    tour = make_tour(instance, path)
    yield {
        "type": "done",
        "line": "L9",
        "work": work,
        "states": states,
        "order": list(tour.order),
        "length": tour.length,
    }
