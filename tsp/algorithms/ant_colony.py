"""Kolonija mrava (osnovni Ant System). Složenost O(iteracije · mravi · n²).

Mrav bira sljedeći grad sa vjerovatnoćom srazmjernom
feromon^pheromone_weight · (1 / udaljenost)^distance_weight. Poslije svake
iteracije feromon isparava, a svaki mrav nanosi 1 / dužina rute na grane svoje rute.
"""

import math
import random

from tsp.algorithms.nearest_neighbor import nearest_neighbor_order
from tsp.core import (
    EPS_DIST,
    EPS_IMPROVE,
    Instance,
    Tour,
    make_tour,
    require_int,
    tour_length,
    trivial_tour,
)


def check_params(
    ants: int | None,
    iterations: int,
    rho: float,
    pheromone_weight: float,
    distance_weight: float,
) -> None:
    """Odbija parametre uz koje kolonija ne bi imala smisla."""
    if ants is not None:
        require_int("ants", ants)
        if ants < 1:
            raise ValueError(f"ants mora biti najmanje 1, a zadato je {ants}")
    require_int("iterations", iterations)
    if iterations < 0:
        raise ValueError(f"iterations ne smije biti negativno, a zadato je {iterations}")
    if not 0 < rho <= 1:
        raise ValueError(f"rho mora biti veće od 0 i najviše 1, a zadato je {rho}")
    for name, value in (
        ("pheromone_weight", pheromone_weight),
        ("distance_weight", distance_weight),
    ):
        if not (math.isfinite(value) and value >= 0):
            raise ValueError(f"{name} mora biti konačan i nenegativan, a zadato je {value}")


# Gornja granica činioca težine grane: proizvod dva takva činioca i njihov zbir
# po svim gradovima ostaju konačni.
FACTOR_MAX = 1e100


def bounded_power(base: float, exponent: float) -> float:
    """base^exponent za nenegativnu osnovu, ograničeno odozgo sa FACTOR_MAX."""
    try:
        return min(base**exponent, FACTOR_MAX)
    except OverflowError:
        return FACTOR_MAX


def closeness(instance: Instance, distance_weight: float) -> list[list[float]]:
    """Matrica (1 / udaljenost)^distance_weight; udaljenost je ograničena odozdo."""
    n = instance.n
    dist = instance.dist
    result = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            value = bounded_power(1.0 / max(dist[i][j], EPS_DIST), distance_weight)
            result[i][j] = value
            result[j][i] = value
    return result


def edge_weights(
    pheromone: list[list[float]], near: list[list[float]], pheromone_weight: float
) -> list[list[float]]:
    """Težina svake grane za izbor: feromon^pheromone_weight · blizina."""
    n = len(pheromone)
    result = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            value = bounded_power(pheromone[i][j], pheromone_weight) * near[i][j]
            result[i][j] = value
            result[j][i] = value
    return result


def build_order(weights: list[list[float]], rng: random.Random) -> list[int]:
    """Ruta jednog mrava: kreće iz nasumičnog grada i bira grane po težinama."""
    n = len(weights)
    current = int(rng.random() * n)
    visited = [False] * n
    visited[current] = True
    order = [current]
    for _ in range(n - 1):
        row = weights[current]
        total = 0.0
        for city in range(n):
            if not visited[city]:
                total += row[city]
        chosen = -1
        if 0.0 < total < math.inf:
            threshold = rng.random() * total
            running = 0.0
            for city in range(n):
                if not visited[city]:
                    running += row[city]
                    # Ako zaokruživanje ne dostigne prag, ostaje posljednji neposjećeni grad.
                    chosen = city
                    if running > threshold:
                        break
        else:
            # Težine ne daju raspodjelu (sve su 0 ili je zbir beskonačan): manji indeks.
            chosen = visited.index(False)
        visited[chosen] = True
        order.append(chosen)
        current = chosen
    return order


def update_pheromone(
    pheromone: list[list[float]], tours: list[tuple[list[int], float]], rho: float
) -> None:
    """Isparavanje, zatim nanošenje 1 / dužina rute na grane rute svakog mrava."""
    keep = 1.0 - rho
    for row in pheromone:
        for j in range(len(row)):
            row[j] *= keep
    for order, length in tours:
        amount = 1.0 / max(length, EPS_DIST)
        for k in range(len(order)):
            a = order[k - 1]
            b = order[k]
            pheromone[a][b] += amount
            pheromone[b][a] = pheromone[a][b]


def solve(
    instance: Instance,
    seed: int = 0,
    ants: int | None = None,
    iterations: int = 100,
    rho: float = 0.3,
    pheromone_weight: float = 1.0,
    distance_weight: float = 5.0,
) -> Tour:
    """Najbolja ruta koju je našao neki mrav; bez iteracija, ruta najbližeg susjeda."""
    check_params(ants, iterations, rho, pheromone_weight, distance_weight)
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    rng = random.Random(seed)
    count = min(n, 20) if ants is None else ants
    best_order = nearest_neighbor_order(instance, 0)
    if iterations == 0:
        return make_tour(instance, best_order)
    initial = count / max(tour_length(instance, best_order), EPS_DIST)
    pheromone = [[initial] * n for _ in range(n)]
    near = closeness(instance, distance_weight)
    best_length = math.inf
    for _ in range(iterations):
        weights = edge_weights(pheromone, near, pheromone_weight)
        tours: list[tuple[list[int], float]] = []
        iter_best = 0
        for ant in range(count):
            order = build_order(weights, rng)
            tours.append((order, tour_length(instance, order)))
            if tours[ant][1] < tours[iter_best][1]:
                iter_best = ant
        if tours[iter_best][1] < best_length - EPS_IMPROVE:
            best_order, best_length = tours[iter_best]
        update_pheromone(pheromone, tours, rho)
    return make_tour(instance, best_order)
