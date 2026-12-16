"""Registar algoritama: jedan spisak za testove, komandnu liniju i mjerenja."""

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any

from tsp.core import Tour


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
_ALL: list[AlgorithmInfo] = []

ALGORITHMS: dict[str, AlgorithmInfo] = {info.name: info for info in _ALL}
