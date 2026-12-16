"""Testovi pet algoritama izvan prijavljenog obima."""

import itertools
import math

import pytest

from tests.helpers import close, drain, optimal_length, route_length
from tsp.algorithms import branch_and_bound, held_karp, mst_approx
from tsp.core import random_instance
from tsp.trace import branch_and_bound as branch_and_bound_trace
from tsp.trace import mst_approx as mst_approx_trace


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
