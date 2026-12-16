"""Gruba sila: provjerava sve rute. Složenost O(n!): (n−1)!/2 ruta, svaka O(n)."""

import itertools
import math

from tsp.core import EPS_IMPROVE, Instance, Tour, make_tour, trivial_tour


def solve(instance: Instance) -> Tour:
    """Optimalna ruta pregledom svih permutacija gradova 1, …, n−1."""
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    dist = instance.dist
    best: tuple[int, ...] = ()
    best_length = math.inf
    for perm in itertools.permutations(range(1, instance.n)):
        # Ruta i njeno ogledalo su iste dužine; provjerava se samo jedna od njih.
        if perm[0] > perm[-1]:
            continue
        length = 0.0
        prev = 0
        for city in perm:
            length += dist[prev][city]
            prev = city
        length += dist[prev][0]
        if length < best_length - EPS_IMPROVE:
            best = perm
            best_length = length
    return make_tour(instance, (0, *best))
