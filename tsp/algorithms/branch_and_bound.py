"""Grananje i ograničavanje: pretraga u dubinu sa odsijecanjem. Najgori slučaj O(n!).

Donja granica djelimične rute: njena cijena, plus najjeftinija grana svakog
neposjećenog grada, plus najjeftinija grana grada 0. Granica je ispravna jer do
kraja rute u svaki neposjećeni grad i nazad u grad 0 mora ući po jedna grana.
"""

from collections.abc import Sequence

from tsp.algorithms.nearest_neighbor import nearest_neighbor_order
from tsp.core import EPS_IMPROVE, Instance, Tour, make_tour, tour_length, trivial_tour


def cheapest_edges(instance: Instance) -> list[float]:
    """Najjeftinija grana svakog grada."""
    n = instance.n
    dist = instance.dist
    return [min(dist[i][j] for j in range(n) if j != i) for i in range(n)]


def neighbors_by_distance(instance: Instance) -> list[list[int]]:
    """Za svaki grad ostali gradovi po rastućoj udaljenosti; izjednačenja po indeksu."""
    n = instance.n
    dist = instance.dist
    return [
        sorted((j for j in range(n) if j != i), key=lambda j: (dist[i][j], j)) for i in range(n)
    ]


def lower_bound(instance: Instance, path: Sequence[int]) -> float:
    """Donja granica dužine svake rute koja počinje djelimičnom rutom `path` (od grada 0)."""
    dist = instance.dist
    cheapest = cheapest_edges(instance)
    cost = sum(dist[path[k - 1]][path[k]] for k in range(1, len(path)))
    on_path = set(path)
    rest = sum(cheapest[city] for city in range(instance.n) if city not in on_path)
    return cost + rest + cheapest[0]


def solve(instance: Instance) -> Tour:
    """Optimalna ruta; početna gornja granica je ruta najbližeg susjeda."""
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    dist = instance.dist
    cheapest = cheapest_edges(instance)
    near = neighbors_by_distance(instance)
    best_order = nearest_neighbor_order(instance, 0)
    best_length = tour_length(instance, best_order)
    visited = [False] * n
    visited[0] = True
    path = [0]

    def search(current: int, cost: float, rest: float) -> None:
        # rest je zbir najjeftinijih grana neposjećenih gradova i grada 0.
        nonlocal best_order, best_length
        if len(path) == n:
            total = cost + dist[current][0]
            if total < best_length - EPS_IMPROVE:
                best_order = list(path)
                best_length = total
            return
        row = dist[current]
        for city in near[current]:
            if visited[city]:
                continue
            new_cost = cost + row[city]
            new_rest = rest - cheapest[city]
            if new_cost + new_rest >= best_length - EPS_IMPROVE:
                continue
            visited[city] = True
            path.append(city)
            search(city, new_cost, new_rest)
            path.pop()
            visited[city] = False

    search(0, 0.0, sum(cheapest))
    return make_tour(instance, best_order)
