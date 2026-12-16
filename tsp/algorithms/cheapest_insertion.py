"""Najjeftinije umetanje: grad se ubacuje tamo gdje najmanje produžava rutu.

Za svaki grad van rute čuva se najbolje mjesto. Poslije umetanja se to mjesto
ponovo traži samo za gradove čija je grana upravo raskinuta; ostali se porede sa
dvije nove grane. Najgori slučaj je O(n³).
"""

from tsp.core import Instance, Tour, make_tour, trivial_tour


def nearest_to_zero(instance: Instance) -> int:
    """Grad najbliži gradu 0; izjednačenje dobija manji indeks."""
    row = instance.dist[0]
    best = 1
    for city in range(2, instance.n):
        if row[city] < row[best]:
            best = city
    return best


def solve(instance: Instance) -> Tour:
    """Ruta građena od grada 0 i njemu najbližeg, umetanjem jednog po jednog grada."""
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    dist = instance.dist
    first = nearest_to_zero(instance)
    tour = [0, first]
    outside = [city for city in range(1, n) if city != first]
    # Najbolje mjesto grada c je grana (after[c], sljedeći u ruti), sa povećanjem increase[c].
    after = [0] * n
    increase = [0.0] * n
    for city in outside:
        # Obje grane rute od dva grada daju isto povećanje.
        increase[city] = dist[0][city] + dist[city][first] - dist[0][first]
    while outside:
        chosen = outside[0]
        for city in outside:
            if increase[city] < increase[chosen]:
                chosen = city
        left = after[chosen]
        position = tour.index(left) + 1
        right = tour[position % len(tour)]
        tour.insert(position, chosen)
        outside.remove(chosen)
        m = len(tour)
        for city in outside:
            row = dist[city]
            if after[city] == left:
                # Grana (left, right) više ne postoji: traži se ponovo po cijeloj ruti.
                best_after = -1
                best_inc = 0.0
                for k in range(m):
                    a = tour[k]
                    b = tour[(k + 1) % m]
                    inc = row[a] + row[b] - dist[a][b]
                    if best_after < 0 or inc < best_inc:
                        best_after = a
                        best_inc = inc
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
    return make_tour(instance, tour)
