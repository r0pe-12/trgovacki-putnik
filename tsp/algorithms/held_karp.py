"""Held-Karp: dinamičko programiranje po podskupovima.

Vrijeme O(n²·2ⁿ), memorija O(n·2ⁿ). Skup gradova je bitmaska (bit i znači grad i),
a tabela je ravan niz indeksiran sa maska·n + grad.
"""

import itertools
import math
from array import array

from tsp.core import Instance, Tour, make_tour, trivial_tour


def solve(instance: Instance) -> Tour:
    """Optimalna ruta; cost[maska·n + j] je najkraći put 0 → … → j kroz gradove iz maske."""
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    dist = instance.dist
    cost = array("d", [math.inf]) * (n << n)
    prev = array("b", [-1]) * (n << n)
    for j in range(1, n):
        cost[(1 | 1 << j) * n + j] = dist[0][j]
        prev[(1 | 1 << j) * n + j] = 0
    for size in range(2, n):
        for subset in itertools.combinations(range(1, n), size):
            mask = 1
            for city in subset:
                mask |= 1 << city
            for j in subset:
                base = (mask ^ (1 << j)) * n
                best = math.inf
                best_k = -1
                # Rastući k i strogo poređenje: izjednačenje dobija manji indeks.
                for k in subset:
                    if k != j:
                        candidate = cost[base + k] + dist[k][j]
                        if candidate < best:
                            best = candidate
                            best_k = k
                cost[mask * n + j] = best
                prev[mask * n + j] = best_k
    full_mask = (1 << n) - 1
    best = math.inf
    last = -1
    for j in range(1, n):
        candidate = cost[full_mask * n + j] + dist[j][0]
        if candidate < best:
            best = candidate
            last = j
    order: list[int] = []
    mask = full_mask
    j = last
    while j != 0:
        order.append(j)
        k = prev[mask * n + j]
        mask ^= 1 << j
        j = k
    order.append(0)
    order.reverse()
    return make_tour(instance, order)
