"""Najbliži susjed: iz trenutnog grada uvijek u najbliži neposjećeni. Složenost O(n²)."""

from tsp.core import Instance, Tour, make_tour, require_int, trivial_tour


def check_start(instance: Instance, start: int) -> None:
    """Odbija početni grad koji nije cijeli broj ili je van opsega."""
    require_int("start", start)
    if instance.n > 0 and not 0 <= start < instance.n:
        raise ValueError(f"start mora biti između 0 i {instance.n - 1}, a zadato je {start}")


def nearest_neighbor_order(instance: Instance, start: int = 0) -> list[int]:
    """Redosljed obilaska, onako kako je građen (počinje gradom start)."""
    n = instance.n
    dist = instance.dist
    visited = [False] * n
    visited[start] = True
    order = [start]
    current = start
    for _ in range(n - 1):
        row = dist[current]
        best = -1
        best_dist = 0.0
        # Strogo poređenje i rastući indeks: izjednačenje dobija manji indeks.
        for city in range(n):
            if not visited[city] and (best < 0 or row[city] < best_dist):
                best = city
                best_dist = row[city]
        visited[best] = True
        order.append(best)
        current = best
    return order


def solve(instance: Instance, start: int = 0) -> Tour:
    """Ruta najbližeg susjeda iz grada start."""
    check_start(instance, start)
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    return make_tour(instance, nearest_neighbor_order(instance, start))
