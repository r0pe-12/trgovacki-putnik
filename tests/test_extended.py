"""Testovi pet algoritama izvan prijavljenog obima."""

import itertools
import math

import pytest

from tests.helpers import close, drain, optimal_length, route_length
from tsp.algorithms import (
    ant_colony,
    branch_and_bound,
    cheapest_insertion,
    held_karp,
    mst_approx,
    nearest_neighbor,
    simulated_annealing,
)
from tsp.core import Instance, random_instance, tour_length
from tsp.trace import ant_colony as ant_colony_trace
from tsp.trace import branch_and_bound as branch_and_bound_trace
from tsp.trace import cheapest_insertion as cheapest_insertion_trace
from tsp.trace import mst_approx as mst_approx_trace
from tsp.trace import simulated_annealing as simulated_annealing_trace


def test_mst_within_twice_optimal() -> None:
    for n in range(4, 9):
        for seed in range(1, 6):
            inst = random_instance(n, seed)
            assert mst_approx.solve(inst).length <= 2 * optimal_length(inst) + 1e-9


def test_mst_tree_edge_count() -> None:
    for n in (4, 7, 12):
        inst = random_instance(n, 3)
        steps = drain(mst_approx_trace.steps(inst))
        edges = [s["edge"] for s in steps if s["type"] == "tree_edge"]
        assert len(edges) == n - 1
        # Stablo: svaka grana spaja novi grad sa gradom koji je već u stablu.
        in_tree = {0}
        for parent, city in edges:
            assert parent in in_tree and city not in in_tree
            in_tree.add(city)
        assert sorted(s["city"] for s in steps if s["type"] == "visit") == list(range(n))


def test_bnb_bound_admissible() -> None:
    for n in (6, 7):
        inst = random_instance(n, 2)
        for size in (2, 3):
            for head in itertools.permutations(range(1, n), size - 1):
                rest = [c for c in range(1, n) if c not in head]
                best = min(
                    route_length(inst, (0, *head, *tail)) for tail in itertools.permutations(rest)
                )
                assert branch_and_bound.lower_bound(inst, (0, *head)) <= best + 1e-9


def test_bnb_step_bounds_match_lower_bound() -> None:
    inst = random_instance(8, 4)
    steps = drain(branch_and_bound_trace.steps(inst))
    checked = [s for s in steps if s["type"] in ("extend", "prune")]
    assert {s["type"] for s in checked} == {"extend", "prune"}
    for step in checked:
        assert close(step["bound"], branch_and_bound.lower_bound(inst, step["path"]))
    assert steps[-1]["nodes"] == sum(1 for s in steps if s["type"] == "extend")
    assert steps[-1]["pruned"] == sum(1 for s in steps if s["type"] == "prune")


def test_bnb_prunes() -> None:
    n = 9
    inst = random_instance(n, 1)
    done = drain(branch_and_bound_trace.steps(inst, detail="summary"))[-1]
    # Puna pretraga: sve djelimične rute od grada 0 sa 2 do n gradova.
    full_search = sum(math.perm(n - 1, k) for k in range(1, n))
    assert done["pruned"] > 0
    assert done["nodes"] < full_search


@pytest.mark.slow
def test_bnb_n13() -> None:
    for seed in (1, 2):
        inst = random_instance(13, seed)
        assert close(branch_and_bound.solve(inst).length, held_karp.solve(inst).length)


def test_ci_inserts_all() -> None:
    for n in (4, 7, 12):
        inst = random_instance(n, 2)
        steps = drain(cheapest_insertion_trace.steps(inst))
        assert steps[-1]["inserted"] == n - 2
        inserts = [s for s in steps if s["type"] == "insert"]
        assert len(inserts) == n - 2
        for step in inserts:
            assert close(step["length"], tour_length(inst, step["tour"]))


def test_ci_square() -> None:
    inst = Instance.from_points([(0, 0), (1, 1), (1, 0), (0, 1)])
    assert close(cheapest_insertion.solve(inst).length, 4.0)


def test_ci_picks_cheapest_insertion() -> None:
    inst = random_instance(9, 5)
    for step in cheapest_insertion_trace.steps(inst):
        if step["type"] != "insert":
            continue
        after = step["tour"]
        before = [c for c in after if c != step["city"]]
        outside = [c for c in range(inst.n) if c not in before]
        cheapest = min(
            inst.dist[before[k - 1]][c]
            + inst.dist[c][before[k]]
            - inst.dist[before[k - 1]][before[k]]
            for c in outside
            for k in range(len(before))
        )
        assert close(tour_length(inst, after) - tour_length(inst, before), cheapest)


def test_sa_returns_best() -> None:
    for seed in (0, 1, 2):
        inst = random_instance(10, seed)
        steps = drain(simulated_annealing_trace.steps(inst, seed=seed, cooling=0.9))
        done = steps[-1]
        seen = [s for s in steps if s["type"] in ("accept", "improve")]
        assert seen
        for step in seen:
            assert close(step["length"], tour_length(inst, step["order"]))
            # Dozvoljeno odstupanje: prag poboljšanja i zaokruživanje pri sabiranju promjena.
            assert done["length"] <= step["length"] + 1e-8


def test_sa_move_count() -> None:
    inst = random_instance(8, 1)
    steps = drain(
        simulated_annealing_trace.steps(inst, cooling=0.5, t_end_factor=0.1, moves_per_temp=10)
    )
    done = steps[-1]
    assert done["moves"] == 40
    moves = [s for s in steps if s["type"] in ("accept", "reject")]
    assert len(moves) == 40
    assert done["accepted"] == sum(1 for s in moves if s["type"] == "accept")
    start = inst.mean_edge
    levels = sorted({s["temperature"] for s in moves}, reverse=True)
    assert len(levels) == 4
    for level, factor in zip(levels, (1, 0.5, 0.25, 0.125), strict=True):
        assert close(level, factor * start)


def test_sa_single_level_when_end_equals_start() -> None:
    inst = random_instance(8, 1)
    steps = drain(
        simulated_annealing_trace.steps(inst, t0_factor=0.5, t_end_factor=0.5, moves_per_temp=10)
    )
    assert steps[-1]["moves"] == 10


def test_sa_default_moves_per_temp() -> None:
    inst = random_instance(6, 1)
    done = drain(simulated_annealing_trace.steps(inst, cooling=0.5, t_end_factor=0.1))[-1]
    assert done["moves"] == 4 * 20 * inst.n


@pytest.mark.parametrize(
    "params",
    [
        {"cooling": 0.0},
        {"cooling": 1.0},
        {"cooling": 1.5},
        {"cooling": math.nan},
        {"moves_per_temp": 0},
        {"t0_factor": 0.0},
        {"t0_factor": -1.0},
        {"t0_factor": math.inf},
        {"t_end_factor": 0.0},
        {"t_end_factor": 1.0},
        {"moves_per_temp": 2.5},
        # Krajnja temperatura iznad početne: hlađenje ne bi imalo nijedan nivo.
        {"t0_factor": 0.0005},
        {"t0_factor": 0.5, "t_end_factor": 0.6},
    ],
)
def test_sa_invalid_params(params: dict[str, float]) -> None:
    inst = random_instance(6, 1)
    with pytest.raises(ValueError):
        simulated_annealing.solve(inst, **params)
    with pytest.raises(ValueError):
        simulated_annealing_trace.steps(inst, **params)


@pytest.mark.parametrize("iterations", [1, 7, 100])
def test_aco_iterations(iterations: int) -> None:
    inst = random_instance(8, 1)
    steps = drain(ant_colony_trace.steps(inst, iterations=iterations))
    assert sum(1 for s in steps if s["type"] == "iteration") == iterations
    assert steps[-1]["iteration"] == iterations


def test_aco_zero_iterations_returns_nearest_neighbor() -> None:
    inst = random_instance(8, 1)
    expected = nearest_neighbor.solve(inst)
    assert ant_colony.solve(inst, iterations=0) == expected
    steps = drain(ant_colony_trace.steps(inst, iterations=0))
    assert [s["type"] for s in steps] == ["done"]
    assert tuple(steps[0]["order"]) == expected.order


def test_aco_pheromone_shape() -> None:
    inst = random_instance(9, 2)
    n = inst.n
    for step in ant_colony_trace.steps(inst, iterations=10):
        if step["type"] != "iteration":
            continue
        matrix = step["pheromone"]
        assert len(matrix) == n
        for i in range(n):
            assert len(matrix[i]) == n
            for j in range(n):
                assert matrix[i][j] > 0
                assert matrix[i][j] == matrix[j][i]
        assert close(step["iter_length"], tour_length(inst, step["iter_order"]))
        assert close(step["best_length"], tour_length(inst, step["best_order"]))
        assert step["best_length"] <= step["iter_length"] + 1e-9


def test_aco_not_worse_than_first_iteration() -> None:
    for seed in (0, 1, 2):
        inst = random_instance(12, seed)
        steps = drain(ant_colony_trace.steps(inst, seed=seed, iterations=30))
        first = next(s for s in steps if s["type"] == "iteration")
        assert steps[-1]["length"] <= first["best_length"] + 1e-9
        improves = [s["length"] for s in steps if s["type"] == "improve"]
        assert improves == sorted(improves, reverse=True)
        assert close(improves[-1], steps[-1]["length"])


def test_aco_full_evaporation_runs() -> None:
    inst = random_instance(8, 3)
    tour = ant_colony.solve(inst, rho=1.0, iterations=20)
    assert close(tour.length, tour_length(inst, tour.order))


@pytest.mark.parametrize(
    "params",
    [
        {"rho": 0.0},
        {"rho": -0.1},
        {"rho": 1.5},
        {"rho": math.nan},
        {"ants": 0},
        {"ants": 2.5},
        {"iterations": -1},
        {"iterations": 2.5},
    ],
)
def test_aco_invalid_params(params: dict[str, float]) -> None:
    inst = random_instance(6, 1)
    with pytest.raises(ValueError):
        ant_colony.solve(inst, **params)
    with pytest.raises(ValueError):
        ant_colony_trace.steps(inst, **params)


@pytest.mark.parametrize("distance_weight", [26.0, 60.0, 400.0])
def test_aco_large_distance_weight_with_zero_distance(distance_weight: float) -> None:
    # Dva grada na istom mjestu: (1 / 1e-12)^težina prelazi opseg float-a.
    inst = Instance.from_points([(0, 0), (0, 0), (1, 0), (1, 1), (0, 1), (2, 3)])
    tour = ant_colony.solve(inst, distance_weight=distance_weight, iterations=5)
    assert sorted(tour.order) == list(range(inst.n))
    assert close(tour.length, tour_length(inst, tour.order))
    steps = drain(ant_colony_trace.steps(inst, distance_weight=distance_weight, iterations=5))
    assert steps[-1]["order"] == list(tour.order)
    for step in steps:
        if step["type"] == "iteration":
            assert all(math.isfinite(v) for row in step["pheromone"] for v in row)
