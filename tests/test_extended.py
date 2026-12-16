"""Testovi pet algoritama izvan prijavljenog obima."""

from tests.helpers import drain, optimal_length
from tsp.algorithms import mst_approx
from tsp.core import random_instance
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
