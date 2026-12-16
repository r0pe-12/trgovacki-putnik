"""Testovi četiri prijavljena algoritma."""

import pytest

from tests.helpers import drain
from tsp.algorithms import brute_force, nearest_neighbor
from tsp.core import Instance, canonical, random_instance
from tsp.trace import brute_force as brute_force_trace
from tsp.trace import nearest_neighbor as nearest_neighbor_trace


def greedy_from(instance: Instance, start: int) -> list[int]:
    """Najbliži susjed napisan nezavisno od paketa."""
    order = [start]
    while len(order) < instance.n:
        row = instance.dist[order[-1]]
        order.append(min((c for c in range(instance.n) if c not in order), key=lambda c: row[c]))
    return order


def test_nn_known() -> None:
    inst = Instance.from_points([(0, 0), (1, 0), (3, 0), (6, 0)])
    assert nearest_neighbor.solve(inst).order == (0, 1, 2, 3)


def test_nn_start() -> None:
    for seed in range(5):
        inst = random_instance(9, seed)
        for start in (0, 3, 8):
            expected = canonical(greedy_from(inst, start))
            assert nearest_neighbor.solve(inst, start=start).order == expected
            done = drain(nearest_neighbor_trace.steps(inst, start=start))[-1]
            assert tuple(done["order"]) == expected


def test_nn_tie_prefers_smaller_index() -> None:
    inst = Instance.from_points([(0, 0), (0, 5), (1, 0), (-1, 0), (0, -5)])
    steps = drain(nearest_neighbor_trace.steps(inst))
    first = next(s for s in steps if s["type"] == "extend")
    assert first["added"] == 2


def test_nn_bad_start() -> None:
    inst = random_instance(6, 1)
    for start in (-1, inst.n):
        with pytest.raises(ValueError):
            nearest_neighbor.solve(inst, start=start)
        with pytest.raises(ValueError):
            nearest_neighbor_trace.steps(inst, start=start)


@pytest.mark.parametrize(("n", "routes"), [(5, 12), (6, 60), (7, 360)])
def test_brute_force_route_count(n: int, routes: int) -> None:
    steps = drain(brute_force_trace.steps(random_instance(n, 1)))
    assert steps[-1]["routes"] == routes
    tries = [s for s in steps if s["type"] == "try"]
    assert len(tries) == routes
    # Nijedna ruta se ne provjerava dvaput, ni kao ogledalo.
    assert len({canonical(s["order"]) for s in tries}) == routes


def test_brute_force_improve_is_decreasing() -> None:
    inst = random_instance(7, 4)
    lengths = [s["length"] for s in brute_force_trace.steps(inst) if s["type"] == "improve"]
    assert lengths == sorted(lengths, reverse=True)
    assert lengths[-1] == pytest.approx(brute_force.solve(inst).length)
