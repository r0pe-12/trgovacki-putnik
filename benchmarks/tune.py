"""Podešavanje parametara simuliranog kaljenja i kolonije mrava.

    python -m benchmarks.tune

Instance imaju sjemena od 5000 naviše; mjerenja koriste 1000 do 4999, pa se
parametri ne podešavaju na instancama na kojima se poslije mjeri. Bira se
kombinacija sa najmanjom prosječnom dužinom rute među onima čije je vrijeme
najviše dvostruko veće od vremena podrazumijevane kombinacije.
"""

import csv
import inspect
import itertools
import statistics
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from tsp.core import random_instance
from tsp.registry import ALGORITHMS

TUNE_SEED_BASE = 5000
SIZES: tuple[int, ...] = (30, 60)
INSTANCES = 5
ALGORITHM_SEEDS = 3
TIME_FACTOR = 2.0
RESULTS = Path(__file__).parent / "tune_results.csv"

Combo = tuple[tuple[str, Any], ...]

# Vrijednost može zavisiti od n (moves_per_temp je umnožak broja gradova).
GRIDS: dict[str, dict[str, list[Any]]] = {
    "simulated_annealing": {"cooling": [0.95, 0.98, 0.99], "moves_per_n": [10, 20, 50]},
    "ant_colony": {"distance_weight": [2.0, 3.0, 5.0], "rho": [0.3, 0.5, 0.7]},
}


def to_params(combo: Combo, n: int) -> dict[str, Any]:
    """Parametri za solve(); moves_per_n se pretvara u moves_per_temp."""
    params: dict[str, Any] = {}
    for key, value in combo:
        if key == "moves_per_n":
            params["moves_per_temp"] = value * n
        else:
            params[key] = value
    return params


def default_combo(name: str) -> Combo:
    """Kombinacija koja odgovara podrazumijevanim vrijednostima u potpisu solve()."""
    signature = inspect.signature(ALGORITHMS[name].solve)
    combo: list[tuple[str, Any]] = []
    for key in GRIDS[name]:
        if key == "moves_per_n":
            # Podrazumijevano None znači 20·n.
            default = signature.parameters["moves_per_temp"].default
            combo.append((key, 20 if default is None else default))
        else:
            combo.append((key, signature.parameters[key].default))
    return tuple(combo)


def evaluate(solve: Callable[..., Any], combo: Combo) -> tuple[float, float]:
    """Prosječna dužina rute i ukupno vrijeme jedne kombinacije."""
    lengths: list[float] = []
    total = 0.0
    for n in SIZES:
        for index in range(INSTANCES):
            instance = random_instance(n, TUNE_SEED_BASE + index)
            for seed in range(ALGORITHM_SEEDS):
                started = time.perf_counter()
                tour = solve(instance, seed=seed, **to_params(combo, n))
                total += time.perf_counter() - started
                lengths.append(tour.length)
    return statistics.fmean(lengths), total


def choose(results: dict[Combo, tuple[float, float]], default: Combo) -> Combo:
    """Najkraća prosječna ruta među kombinacijama do TIME_FACTOR puta sporijim od podrazumijevane."""
    budget = TIME_FACTOR * results[default][1]
    allowed = [combo for combo, (_, seconds) in results.items() if seconds <= budget]
    return min(allowed, key=lambda combo: results[combo][0])


def tune(name: str) -> tuple[dict[Combo, tuple[float, float]], Combo, Combo]:
    """Sve kombinacije mreže za jedan algoritam, podrazumijevana i izabrana."""
    grid = GRIDS[name]
    default = default_combo(name)
    combos = [tuple(zip(grid, values)) for values in itertools.product(*grid.values())]
    if default not in combos:
        combos.append(default)
    results: dict[Combo, tuple[float, float]] = {}
    for combo in combos:
        results[combo] = evaluate(ALGORITHMS[name].solve, combo)
        print(f"{name} {dict(combo)}: {results[combo][0]:.4f}, {results[combo][1]:.1f} s")
        sys.stdout.flush()
    return results, default, choose(results, default)


def main() -> None:
    rows: list[list[Any]] = []
    for name in GRIDS:
        results, default, chosen = tune(name)
        for combo, (length, seconds) in results.items():
            label = " ".join(f"{key}={value}" for key, value in combo)
            mark = "chosen" if combo == chosen else ""
            mark = (mark + " default").strip() if combo == default else mark
            rows.append([name, label, f"{length:.6f}", f"{seconds:.3f}", mark])
        print(f"{name}: podrazumijevano {dict(default)}, izabrano {dict(chosen)}")
    with RESULTS.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["algo", "params", "mean_length", "time_s", "mark"])
        writer.writerows(rows)


if __name__ == "__main__":
    main()
