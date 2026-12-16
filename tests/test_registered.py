"""Testovi četiri prijavljena algoritma."""

import itertools
import math
import random

import pytest

from tests.helpers import close, drain
from tsp.algorithms import brute_force, held_karp, nearest_neighbor, two_opt
from tsp.core import EPS_IMPROVE, Instance, canonical, random_instance, shuffled, tour_length
from tsp.trace import brute_force as brute_force_trace
from tsp.trace import held_karp as held_karp_trace
from tsp.trace import nearest_neighbor as nearest_neighbor_trace
from tsp.trace import two_opt as two_opt_trace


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
    # Necijeli broj se odbija odmah, a ne greškom tipa usred algoritma.
    for start in (-1, inst.n, 1.5):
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


@pytest.mark.parametrize(("n", "states"), [(5, 32), (6, 80)])
def test_held_karp_states(n: int, states: int) -> None:
    steps = drain(held_karp_trace.steps(random_instance(n, 1)))
    assert steps[-1]["states"] == states
    subsets = [s for s in steps if s["type"] == "subset"]
    assert len(subsets) == states
    assert len({(s["mask"], s["end"]) for s in subsets}) == states
    # Maska je skup gradova: sadrži grad 0 i krajnji grad.
    assert all(s["mask"] & 1 and s["mask"] >> s["end"] & 1 for s in subsets)


def test_held_karp_level_steps() -> None:
    for n in (5, 6, 7):
        steps = drain(held_karp_trace.steps(random_instance(n, 2)))
        assert [s["size"] for s in steps if s["type"] == "level"] == list(range(1, n))


def test_held_karp_reconstruct() -> None:
    inst = random_instance(7, 3)
    steps = drain(held_karp_trace.steps(inst))
    edges = [s["edge"] for s in steps if s["type"] == "reconstruct"]
    assert len(edges) == inst.n
    order = steps[-1]["order"]
    tour_edges = {frozenset((order[k - 1], order[k])) for k in range(inst.n)}
    assert {frozenset(e) for e in edges} == tour_edges
    assert close(sum(inst.dist[a][b] for a, b in edges), steps[-1]["length"])


def test_held_karp_subset_costs_are_optimal_paths() -> None:
    inst = random_instance(6, 5)
    for step in held_karp_trace.steps(inst):
        if step["type"] != "subset":
            continue
        end = step["end"]
        inner = [c for c in range(1, inst.n) if step["mask"] >> c & 1 and c != end]
        best = min(
            sum(inst.dist[a][b] for a, b in itertools.pairwise((0, *perm, end)))
            for perm in itertools.permutations(inner)
        )
        assert close(step["cost"], best)


@pytest.mark.slow
def test_held_karp_n10() -> None:
    for seed in (1, 2):
        inst = random_instance(10, seed)
        assert close(held_karp.solve(inst).length, brute_force.solve(inst).length)


def best_two_opt_delta(instance: Instance, order: tuple[int, ...]) -> float:
    """Najbolja promjena dužine preko svih 2-opt zamjena, grubom silom."""
    n = len(order)
    best = 0.0
    for i in range(n):
        for j in range(i + 1, n):
            candidate = list(order)
            candidate[i : j + 1] = candidate[i : j + 1][::-1]
            best = min(best, tour_length(instance, candidate) - tour_length(instance, order))
    return best


def test_two_opt_uncrosses() -> None:
    inst = Instance.from_points([(0, 0), (1, 1), (1, 0), (0, 1)])
    tour = two_opt.solve(inst, initial=[0, 1, 2, 3])
    assert close(tour.length, 4.0)
    done = drain(two_opt_trace.steps(inst, initial=[0, 1, 2, 3]))[-1]
    assert done["swaps"] == 1
    assert done["passes"] == 2


def test_two_opt_not_worse() -> None:
    rng = random.Random(11)
    for seed in range(5):
        inst = random_instance(12, seed)
        assert two_opt.solve(inst).length <= nearest_neighbor.solve(inst).length + 1e-9
        initial = shuffled(list(range(inst.n)), rng)
        tour = two_opt.solve(inst, initial=initial)
        assert tour.length <= tour_length(inst, initial) + 1e-9
        done = drain(two_opt_trace.steps(inst, initial=initial))[-1]
        assert tuple(done["order"]) == tour.order


def test_two_opt_local_optimum() -> None:
    rng = random.Random(5)
    for seed in range(5):
        inst = random_instance(11, seed)
        for initial in (None, shuffled(list(range(inst.n)), rng)):
            tour = two_opt.solve(inst, initial=initial)
            assert best_two_opt_delta(inst, tour.order) >= -EPS_IMPROVE - 1e-12


def test_two_opt_swap_lengths_match_orders() -> None:
    inst = random_instance(12, 3)
    initial = shuffled(list(range(inst.n)), random.Random(1))
    swaps = [s for s in two_opt_trace.steps(inst, initial=initial) if s["type"] == "swap"]
    assert swaps
    lengths = [s["length"] for s in swaps]
    assert lengths == sorted(lengths, reverse=True)
    for step in swaps:
        assert close(step["length"], tour_length(inst, step["order"]))


@pytest.mark.parametrize("initial", [[0, 0, 1], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 6]])
def test_two_opt_bad_initial(initial: list[int]) -> None:
    inst = random_instance(6, 1)
    with pytest.raises(ValueError):
        two_opt.solve(inst, initial=initial)
    with pytest.raises(ValueError):
        two_opt_trace.steps(inst, initial=initial)


def test_two_opt_circle_terminates() -> None:
    n = 12
    points = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n)) for k in range(n)]
    inst = Instance.from_points(points)
    perimeter = n * 2 * math.sin(math.pi / n)
    assert close(two_opt.solve(inst).length, perimeter)
    scrambled = shuffled(list(range(n)), random.Random(2))
    assert close(two_opt.solve(inst, initial=scrambled).length, perimeter)
