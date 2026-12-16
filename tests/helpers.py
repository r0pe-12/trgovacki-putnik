"""Pomoćne funkcije za testove, nezavisne od algoritama u paketu."""

import itertools
import math
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from tsp.core import Instance

PSEUDOCODE_DIR = Path(__file__).resolve().parent.parent / "pseudocode"


def close(a: float, b: float) -> bool:
    """Poređenje dužina po pravilu iz plana."""
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)


def route_length(instance: Instance, order: Sequence[int]) -> float:
    """Dužina zatvorene rute, računata direktno iz matrice."""
    n = len(order)
    if n <= 1:
        return 0.0
    return sum(instance.dist[order[k]][order[(k + 1) % n]] for k in range(n))


def optimal_length(instance: Instance) -> float:
    """Optimalna dužina grubom silom preko svih permutacija."""
    n = instance.n
    if n <= 1:
        return 0.0
    return min(route_length(instance, (0, *perm)) for perm in itertools.permutations(range(1, n)))


def pseudocode_labels(name: str) -> set[str]:
    """Oznake linija iz pseudocode/<ime>.txt."""
    text = (PSEUDOCODE_DIR / f"{name}.txt").read_text(encoding="utf-8")
    return {line.split("\t", 1)[0] for line in text.splitlines() if line.strip()}


def drain(gen: Iterator[dict[str, Any]]) -> list[dict[str, Any]]:
    """Izvlači sve korake iz generatora."""
    return list(gen)
