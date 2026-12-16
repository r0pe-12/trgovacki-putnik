"""Simulirano kaljenje kao generator koraka.

Rad (`work`): n čitanja udaljenosti za dužinu početne rute, četiri čitanja po
potezu i po jedna operacija za svaki element pomjeren pri obrtanju dijela rute.
Brojači: `moves` (potezi), `accepted` (prihvaćeni potezi).

U sažetom režimu broj poteza je poznat unaprijed, pa se javlja svaki k-ti potez.
Korak `improve` se javlja samo uz potez koji je i sam javljen, dok ima ključnog
budžeta.
"""

import math
import random
from collections.abc import Iterator
from typing import Any

from tsp.algorithms.simulated_annealing import check_params, level_count
from tsp.core import EPS_IMPROVE, Instance, make_tour, shuffled, tour_length, trivial_tour
from tsp.trace.sampling import Sampler, check_detail


def steps(
    instance: Instance,
    detail: str = "full",
    minor_budget: int = 40_000,
    key_budget: int = 10_000,
    seed: int = 0,
    t0_factor: float = 1.0,
    cooling: float = 0.98,
    moves_per_temp: int | None = None,
    t_end_factor: float = 0.001,
) -> Iterator[dict[str, Any]]:
    """Koraci `accept`, `reject` i `improve`, na kraju `done`."""
    full = check_detail(detail)
    check_params(t0_factor, cooling, moves_per_temp, t_end_factor)
    per_level = 20 * instance.n if moves_per_temp is None else moves_per_temp
    t_start = t0_factor * instance.mean_edge
    t_end = t_end_factor * instance.mean_edge
    total = 0
    if trivial_tour(instance) is None:
        total = level_count(t_start, t_end, cooling) * per_level
    minor = Sampler(minor_budget, total)
    key = Sampler(key_budget)
    return _steps(instance, full, minor, key, seed, t_start, t_end, cooling, per_level)


def _steps(
    instance: Instance,
    full: bool,
    minor: Sampler,
    key: Sampler,
    seed: int,
    t_start: float,
    t_end: float,
    cooling: float,
    per_level: int,
) -> Iterator[dict[str, Any]]:
    trivial = trivial_tour(instance)
    if trivial is not None:
        yield {
            "type": "done",
            "line": "L12",
            "work": 0,
            "moves": 0,
            "accepted": 0,
            "order": list(trivial.order),
            "length": trivial.length,
        }
        return
    n = instance.n
    dist = instance.dist
    rng = random.Random(seed)
    order = shuffled(range(n), rng)
    length = tour_length(instance, order)
    best_order = list(order)
    best_length = length
    work = n
    moves = 0
    accepted = 0
    temperature = t_start
    while temperature >= t_end:
        for _ in range(per_level):
            i = int(rng.random() * n)
            j = (i + 2 + int(rng.random() * (n - 3))) % n
            if i > j:
                i, j = j, i
            a = order[i]
            b = order[i + 1]
            c = order[j]
            d = order[(j + 1) % n]
            delta = dist[a][c] + dist[b][d] - dist[a][b] - dist[c][d]
            work += 4
            moves += 1
            report = full or minor.take()
            if delta <= 0 or rng.random() < math.exp(-delta / temperature):
                order[i + 1 : j + 1] = order[j:i:-1]
                length += delta
                work += j - i
                accepted += 1
                if report:
                    yield {
                        "type": "accept",
                        "line": "L8",
                        "work": work,
                        "moves": moves,
                        "accepted": accepted,
                        "order": list(order),
                        "length": length,
                        "delta": delta,
                        "temperature": temperature,
                    }
                if length < best_length - EPS_IMPROVE:
                    best_order = list(order)
                    best_length = length
                    if full or (report and key.take()):
                        yield {
                            "type": "improve",
                            "line": "L9",
                            "work": work,
                            "moves": moves,
                            "accepted": accepted,
                            "order": list(order),
                            "length": length,
                            "temperature": temperature,
                        }
            elif report:
                yield {
                    "type": "reject",
                    "line": "L10",
                    "work": work,
                    "moves": moves,
                    "accepted": accepted,
                    "edges": [[a, b], [c, d]],
                    "delta": delta,
                    "temperature": temperature,
                }
        temperature *= cooling
    tour = make_tour(instance, best_order)
    yield {
        "type": "done",
        "line": "L12",
        "work": work,
        "moves": moves,
        "accepted": accepted,
        "order": list(tour.order),
        "length": tour.length,
    }
