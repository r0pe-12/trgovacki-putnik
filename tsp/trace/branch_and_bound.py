"""Grananje i ograničavanje kao generator koraka.

Rad (`work`): čitanja udaljenosti za rutu najbližeg susjeda i njenu dužinu,
n(n−1) čitanja za najjeftinije grane i isto toliko za redosljed susjeda; zatim
po dva čitanja za svako razmatrano dijete (udaljenost i unaprijed izračunata
najjeftinija grana) i jedno čitanje pri zatvaranju potpune rute. Brojači:
`nodes` (proširene djelimične rute), `pruned` (odsječene grane).
"""

from collections.abc import Iterator
from typing import Any

from tsp.algorithms.branch_and_bound import cheapest_edges, neighbors_by_distance
from tsp.algorithms.nearest_neighbor import nearest_neighbor_order
from tsp.core import EPS_IMPROVE, Instance, make_tour, tour_length, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
) -> Iterator[dict[str, Any]]:
    """Koraci `extend`, `prune` i `improve`, na kraju `done`."""
    full = check_detail(detail)
    return _steps(instance, full, Sampler(minor_budget), Sampler(key_budget))


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L12",
            "work": 0,
            "nodes": 0,
            "pruned": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    cheapest = cheapest_edges(instance)
    near = neighbors_by_distance(instance)
    best_order = nearest_neighbor_order(instance, 0)
    best_length = tour_length(instance, best_order)
    work = n * (n - 1) // 2 + n + 2 * n * (n - 1)
    nodes = 0
    pruned = 0
    visited = [False] * n
    visited[0] = True
    path = [0]

    def search(current: int, cost: float, rest: float) -> Iterator[dict[str, Any]]:
        nonlocal best_order, best_length, work, nodes, pruned
        if len(path) == n:
            total = cost + dist[current][0]
            work += 1
            if total < best_length - EPS_IMPROVE:
                best_order = list(path)
                best_length = total
                if full or key.take():
                    yield {
                        "type": "improve",
                        "line": "L5",
                        "work": work,
                        "nodes": nodes,
                        "pruned": pruned,
                        "order": list(path),
                        "length": total,
                    }
            return
        row = dist[current]
        for city in near[current]:
            if visited[city]:
                continue
            new_cost = cost + row[city]
            new_rest = rest - cheapest[city]
            bound = new_cost + new_rest
            work += 2
            if bound >= best_length - EPS_IMPROVE:
                pruned += 1
                if full or minor.take():
                    yield {
                        "type": "prune",
                        "line": "L9",
                        "work": work,
                        "nodes": nodes,
                        "pruned": pruned,
                        "path": [*path, city],
                        "bound": bound,
                        "best_length": best_length,
                    }
                continue
            visited[city] = True
            path.append(city)
            nodes += 1
            if full or minor.take():
                yield {
                    "type": "extend",
                    "line": "L10",
                    "work": work,
                    "nodes": nodes,
                    "pruned": pruned,
                    "path": list(path),
                    "cost": new_cost,
                    "bound": bound,
                }
            yield from search(city, new_cost, new_rest)
            path.pop()
            visited[city] = False

    yield from search(0, 0.0, sum(cheapest))
    tour = make_tour(instance, best_order)
    yield {
        "type": "done",
        "line": "L12",
        "work": work,
        "nodes": nodes,
        "pruned": pruned,
        "order": list(tour.order),
        "length": tour.length,
    }
