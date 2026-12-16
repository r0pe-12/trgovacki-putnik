"""Najjeftinije umetanje kao generator koraka.

Rad (`work`): n−1 čitanja za grad najbliži gradu 0 i jedno za dužinu početne
rute; zatim tri čitanja udaljenosti za svako izračunato povećanje (grad van
rute i jedna grana rute). Brojač: `inserted` (umetnuti gradovi).
"""

from collections.abc import Iterator
from typing import Any

from tsp.algorithms.cheapest_insertion import nearest_to_zero
from tsp.core import Instance, make_tour, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
) -> Iterator[dict[str, Any]]:
    """Koraci `consider` i `insert`, na kraju `done`."""
    full = check_detail(detail)
    return _steps(instance, full, Sampler(minor_budget), Sampler(key_budget))


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L9",
            "work": 0,
            "inserted": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    first = nearest_to_zero(instance)
    tour = [0, first]
    length = 2 * dist[0][first]
    work = n
    inserted = 0
    outside = [city for city in range(1, n) if city != first]
    after = [0] * n
    increase = [0.0] * n
    for city in outside:
        increase[city] = dist[0][city] + dist[city][first] - dist[0][first]
        work += 3
    while outside:
        chosen = outside[0]
        for city in outside:
            if full or minor.take():
                a = after[city]
                yield {
                    "type": "consider",
                    "line": "L4",
                    "work": work,
                    "inserted": inserted,
                    "city": city,
                    "between": [a, tour[(tour.index(a) + 1) % len(tour)]],
                    "increase": increase[city],
                    "tour": list(tour),
                }
            if increase[city] < increase[chosen]:
                chosen = city
        left = after[chosen]
        position = tour.index(left) + 1
        right = tour[position % len(tour)]
        tour.insert(position, chosen)
        outside.remove(chosen)
        length += increase[chosen]
        inserted += 1
        if full or key.take():
            yield {
                "type": "insert",
                "line": "L6",
                "work": work,
                "inserted": inserted,
                "city": chosen,
                "between": [left, right],
                "tour": list(tour),
                "length": length,
            }
        m = len(tour)
        for city in outside:
            row = dist[city]
            if after[city] == left:
                best_after = -1
                best_inc = 0.0
                for k in range(m):
                    a = tour[k]
                    b = tour[(k + 1) % m]
                    inc = row[a] + row[b] - dist[a][b]
                    if best_after < 0 or inc < best_inc:
                        best_after = a
                        best_inc = inc
                work += 3 * m
                after[city] = best_after
                increase[city] = best_inc
            else:
                inc = row[left] + row[chosen] - dist[left][chosen]
                if inc < increase[city]:
                    after[city] = left
                    increase[city] = inc
                inc = row[chosen] + row[right] - dist[chosen][right]
                if inc < increase[city]:
                    after[city] = chosen
                    increase[city] = inc
                work += 6
    result = make_tour(instance, tour)
    yield {
        "type": "done",
        "line": "L9",
        "work": work,
        "inserted": inserted,
        "order": list(result.order),
        "length": result.length,
    }
