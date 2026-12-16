"""MST 2-aproksimacija kao generator koraka.

Rad (`work`): n−1 čitanja udaljenosti za početne ključeve, po jedno čitanje za
svaki grad van stabla kad se ključevi osvježavaju, i n čitanja za dužinu rute.
Obilazak stabla ne čita udaljenosti. Brojača nema.
"""

from collections.abc import Iterator
from typing import Any

from tsp.algorithms.mst_approx import tree_children
from tsp.core import Instance, make_tour, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
) -> Iterator[dict[str, Any]]:
    """Koraci `tree_edge`, `visit` i `shortcut`, na kraju `done`."""
    full = check_detail(detail)
    return _steps(instance, full, Sampler(key_budget))


def _steps(instance: Instance, full: bool, key: Sampler) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L10",
            "work": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    in_tree = [False] * n
    in_tree[0] = True
    parent = [0] * n
    key_of = list(dist[0])
    work = n - 1
    for _ in range(n - 1):
        best = -1
        for city in range(n):
            if not in_tree[city] and (best < 0 or key_of[city] < key_of[best]):
                best = city
        in_tree[best] = True
        if full or key.take():
            yield {"type": "tree_edge", "line": "L4", "work": work, "edge": [parent[best], best]}
        row = dist[best]
        for city in range(n):
            if not in_tree[city]:
                work += 1
                if row[city] < key_of[city]:
                    key_of[city] = row[city]
                    parent[city] = best
    children = tree_children(parent)
    path: list[int] = []
    stack = [0]
    while stack:
        city = stack.pop()
        # Šetnja po stablu bi se vratila kroz već posjećene gradove; ruta ih preskače.
        if path and parent[city] != path[-1] and (full or key.take()):
            yield {
                "type": "shortcut",
                "line": "L8",
                "work": work,
                "skipped": _ancestors(parent, path[-1], parent[city]),
                "from": path[-1],
                "to": city,
            }
        path.append(city)
        if full or key.take():
            yield {"type": "visit", "line": "L7", "work": work, "city": city, "path": list(path)}
        stack.extend(reversed(children[city]))
    if parent[path[-1]] != 0 and (full or key.take()):
        yield {
            "type": "shortcut",
            "line": "L9",
            "work": work,
            "skipped": _ancestors(parent, path[-1], 0)[:-1],
            "from": path[-1],
            "to": 0,
        }
    tour = make_tour(instance, path)
    work += n
    yield {
        "type": "done",
        "line": "L10",
        "work": work,
        "order": list(tour.order),
        "length": tour.length,
    }


def _ancestors(parent: list[int], city: int, top: int) -> list[int]:
    """Preci grada `city`, redom naviše, zaključno sa gradom `top`."""
    result: list[int] = []
    while city != top:
        city = parent[city]
        result.append(city)
    return result
