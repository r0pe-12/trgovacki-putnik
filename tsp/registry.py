"""Registar algoritama: jedan spisak za testove, komandnu liniju i mjerenja."""

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any

from tsp.algorithms import (
    ant_colony,
    branch_and_bound,
    brute_force,
    cheapest_insertion,
    held_karp,
    mst_approx,
    nearest_neighbor,
    simulated_annealing,
    two_opt,
)
from tsp.core import Tour
from tsp.trace import ant_colony as ant_colony_trace
from tsp.trace import branch_and_bound as branch_and_bound_trace
from tsp.trace import brute_force as brute_force_trace
from tsp.trace import cheapest_insertion as cheapest_insertion_trace
from tsp.trace import held_karp as held_karp_trace
from tsp.trace import mst_approx as mst_approx_trace
from tsp.trace import nearest_neighbor as nearest_neighbor_trace
from tsp.trace import simulated_annealing as simulated_annealing_trace
from tsp.trace import two_opt as two_opt_trace


@dataclass(frozen=True)
class AlgorithmInfo:
    """Opis jednog algoritma i njegova dva ulaza."""

    name: str  # ime modula, npr. "held_karp"
    title: str  # naziv na našem jeziku
    group: str  # "exact" | "approx" | "constructive" | "local" | "meta"
    solve: Callable[..., Tour]
    steps: Callable[..., Iterator[dict[str, Any]]]
    exact: bool
    randomized: bool
    cli_max_n: int | None  # granica u komandnoj liniji bez --force


# Redosljed: tačni, aproksimacioni, konstruktivni, lokalna pretraga, metaheuristike.
_ALL: list[AlgorithmInfo] = [
    AlgorithmInfo(
        name="brute_force",
        title="Gruba sila",
        group="exact",
        solve=brute_force.solve,
        steps=brute_force_trace.steps,
        exact=True,
        randomized=False,
        cli_max_n=12,
    ),
    AlgorithmInfo(
        name="held_karp",
        title="Held-Karp",
        group="exact",
        solve=held_karp.solve,
        steps=held_karp_trace.steps,
        exact=True,
        randomized=False,
        cli_max_n=22,
    ),
    AlgorithmInfo(
        name="branch_and_bound",
        title="Grananje i ograničavanje",
        group="exact",
        solve=branch_and_bound.solve,
        steps=branch_and_bound_trace.steps,
        exact=True,
        randomized=False,
        cli_max_n=30,
    ),
    AlgorithmInfo(
        name="mst_approx",
        title="MST 2-aproksimacija",
        group="approx",
        solve=mst_approx.solve,
        steps=mst_approx_trace.steps,
        exact=False,
        randomized=False,
        cli_max_n=None,
    ),
    AlgorithmInfo(
        name="nearest_neighbor",
        title="Najbliži susjed",
        group="constructive",
        solve=nearest_neighbor.solve,
        steps=nearest_neighbor_trace.steps,
        exact=False,
        randomized=False,
        cli_max_n=None,
    ),
    AlgorithmInfo(
        name="cheapest_insertion",
        title="Najjeftinije umetanje",
        group="constructive",
        solve=cheapest_insertion.solve,
        steps=cheapest_insertion_trace.steps,
        exact=False,
        randomized=False,
        cli_max_n=None,
    ),
    AlgorithmInfo(
        name="two_opt",
        title="2-opt",
        group="local",
        solve=two_opt.solve,
        steps=two_opt_trace.steps,
        exact=False,
        randomized=False,
        cli_max_n=None,
    ),
    AlgorithmInfo(
        name="simulated_annealing",
        title="Simulirano kaljenje",
        group="meta",
        solve=simulated_annealing.solve,
        steps=simulated_annealing_trace.steps,
        exact=False,
        randomized=True,
        cli_max_n=None,
    ),
    AlgorithmInfo(
        name="ant_colony",
        title="Kolonija mrava",
        group="meta",
        solve=ant_colony.solve,
        steps=ant_colony_trace.steps,
        exact=False,
        randomized=True,
        cli_max_n=None,
    ),
]

ALGORITHMS: dict[str, AlgorithmInfo] = {info.name: info for info in _ALL}
