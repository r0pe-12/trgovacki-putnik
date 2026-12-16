"""2-opt: lokalna pretraga zamjenom dvije grane.

Jedan prolaz je O(n²): promjena dužine se računa u O(1), a obrtanje dijela rute u O(n).
"""

from collections.abc import Sequence

from tsp.algorithms.nearest_neighbor import nearest_neighbor_order
from tsp.core import EPS_IMPROVE, Instance, Tour, make_tour, trivial_tour


def check_initial(instance: Instance, initial: Sequence[int] | None) -> None:
    """Odbija početnu rutu koja nije permutacija gradova 0, …, n−1."""
    if initial is not None and sorted(initial) != list(range(instance.n)):
        raise ValueError(f"initial mora sadržati svaki grad od 0 do {instance.n - 1} tačno jednom")


def initial_order(instance: Instance, initial: Sequence[int] | None) -> list[int]:
    """Početna ruta: zadata, ili ruta najbližeg susjeda iz grada 0."""
    if initial is not None:
        return list(initial)
    return nearest_neighbor_order(instance, 0)


def solve(instance: Instance, initial: Sequence[int] | None = None) -> Tour:
    """Popravlja početnu rutu dok jedan cijeli prolaz ne prođe bez zamjene."""
    check_initial(instance, initial)
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    dist = instance.dist
    order = initial_order(instance, initial)
    improved = True
    while improved:
        improved = False
        for i in range(n - 1):
            a = order[i]
            b = order[i + 1]
            for j in range(i + 2, n):
                # Prva i posljednja grana rute dijele grad, pa nisu par za zamjenu.
                if i == 0 and j == n - 1:
                    continue
                c = order[j]
                d = order[(j + 1) % n]
                delta = dist[a][c] + dist[b][d] - dist[a][b] - dist[c][d]
                if delta < -EPS_IMPROVE:
                    # Zamjena grana (a, b), (c, d) granama (a, c), (b, d).
                    order[i + 1 : j + 1] = order[j:i:-1]
                    b = c
                    improved = True
    return make_tour(instance, order)
