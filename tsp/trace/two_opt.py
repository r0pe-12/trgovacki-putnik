"""2-opt kao generator koraka.

Rad (`work`): čitanja udaljenosti pri pravljenju početne rute i računanju njene
dužine, četiri čitanja po provjerenom paru grana i po jedna operacija za svaki
element pomjeren pri obrtanju dijela rute. Brojači: `pairs` (provjereni parovi),
`swaps` (zamjene), `passes` (završeni prolazi).
"""

from collections.abc import Iterator, Sequence
from typing import Any

from tsp.algorithms.two_opt import check_initial, initial_order
from tsp.core import EPS_IMPROVE, Instance, make_tour, tour_length, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
    initial: Sequence[int] | None = None,
) -> Iterator[dict[str, Any]]:
    """Koraci `consider`, `swap` i `pass`, na kraju `done`."""
    full = check_detail(detail)
    check_initial(instance, initial)
    start = None if initial is None else list(initial)
    return _steps(instance, full, Sampler(minor_budget), Sampler(key_budget), start)


def _steps(
    instance: Instance, full: bool, minor: Sampler, key: Sampler, initial: list[int] | None
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L9",
            "work": 0,
            "pairs": 0,
            "swaps": 0,
            "passes": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    order = initial_order(instance, initial)
    length = tour_length(instance, order)
    # Najbliži susjed čita n(n−1)/2 udaljenosti; dužina rute još n.
    work = n if initial is not None else n * (n - 1) // 2 + n
    pairs = 0
    swaps = 0
    passes = 0
    improved = True
    while improved:
        improved = False
        for i in range(n - 1):
            a = order[i]
            b = order[i + 1]
            for j in range(i + 2, n):
                if i == 0 and j == n - 1:
                    continue
                c = order[j]
                d = order[(j + 1) % n]
                delta = dist[a][c] + dist[b][d] - dist[a][b] - dist[c][d]
                work += 4
                pairs += 1
                if full or minor.take():
                    yield {
                        "type": "consider",
                        "line": "L5",
                        "work": work,
                        "pairs": pairs,
                        "swaps": swaps,
                        "passes": passes,
                        "edges": [[a, b], [c, d]],
                        "delta": delta,
                    }
                if delta < -EPS_IMPROVE:
                    order[i + 1 : j + 1] = order[j:i:-1]
                    length += delta
                    work += j - i
                    swaps += 1
                    improved = True
                    if full or key.take():
                        yield {
                            "type": "swap",
                            "line": "L7",
                            "work": work,
                            "pairs": pairs,
                            "swaps": swaps,
                            "passes": passes,
                            "edges": [[a, b], [c, d]],
                            "order": list(order),
                            "length": length,
                        }
                    b = c
        passes += 1
        if full or key.take():
            yield {
                "type": "pass",
                "line": "L8",
                "work": work,
                "pairs": pairs,
                "swaps": swaps,
                "passes": passes,
                "improved": improved,
            }
    tour = make_tour(instance, order)
    yield {
        "type": "done",
        "line": "L9",
        "work": work,
        "pairs": pairs,
        "swaps": swaps,
        "passes": passes,
        "order": list(tour.order),
        "length": tour.length,
    }
