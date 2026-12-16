"""Podešavanje parametara simuliranog kaljenja i kolonije mrava.

    python -m benchmarks.tune

Instance imaju sjemena od 5000 naviše; mjerenja koriste 1000 do 4999, pa se
parametri ne podešavaju na instancama na kojima se poslije mjeri. Najbolja je
kombinacija sa najmanjom prosječnom dužinom rute među onima čije je vrijeme
najviše dvostruko veće od vremena podrazumijevane kombinacije.

Najbolja kombinacija se usvaja samo ako je razlika veća od šuma: svako
pokretanje (ista instanca, isto sjeme) se upari sa pokretanjem podrazumijevane
kombinacije, pa se traži da prosječno skraćenje bude veće od NOISE_SIGMAS
standardnih grešaka te uparene razlike. Inače ostaju podrazumijevane vrijednosti.
"""

import csv
import inspect
import itertools
import math
import statistics
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from tsp.core import random_instance
from tsp.registry import ALGORITHMS

TUNE_SEED_BASE = 5000
SIZES: tuple[int, ...] = (30, 60)
INSTANCES = 5
ALGORITHM_SEEDS = 3
TIME_FACTOR = 2.0
# Skraćenje se usvaja samo ako je veće od ovoliko standardnih grešaka uparene razlike.
NOISE_SIGMAS = 2.0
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


def evaluate(solve: Callable[..., Any], combo: Combo) -> tuple[list[float], float]:
    """Dužine ruta po pokretanjima (uvijek istim redom) i ukupno vrijeme jedne kombinacije."""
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
    return lengths, total


def choose(results: dict[Combo, tuple[float, float]], default: Combo) -> Combo:
    """Najkraća prosječna ruta među kombinacijama do TIME_FACTOR puta sporijim od podrazumijevane."""
    budget = TIME_FACTOR * results[default][1]
    allowed = [combo for combo, (_, seconds) in results.items() if seconds <= budget]
    return min(allowed, key=lambda combo: results[combo][0])


def paired_difference(base: Sequence[float], other: Sequence[float]) -> tuple[float, float]:
    """Prosječna razlika dužina (other prema base) u procentima i njena standardna greška."""
    diffs = [(b / a - 1.0) * 100.0 for a, b in zip(base, other, strict=True)]
    error = statistics.stdev(diffs) / math.sqrt(len(diffs)) if len(diffs) > 1 else 0.0
    return statistics.fmean(diffs), error


def beyond_noise(difference: float, error: float) -> bool:
    """Da li je skraćenje veće od šuma (razlika je negativna kad je ruta kraća)."""
    return difference < -NOISE_SIGMAS * error


@dataclass(frozen=True)
class Tuning:
    """Ishod podešavanja jednog algoritma."""

    results: dict[Combo, tuple[float, float]]  # prosječna dužina i ukupno vrijeme
    differences: dict[Combo, tuple[float, float]]  # uparena razlika prema podrazumijevanoj
    default: Combo
    best: Combo  # najkraća prosječna ruta u okviru vremena
    adopted: Combo  # best ako je razlika veća od šuma, inače default


def tune(name: str) -> Tuning:
    """Sve kombinacije mreže za jedan algoritam, najbolja i usvojena."""
    grid = GRIDS[name]
    default = default_combo(name)
    combos = [tuple(zip(grid, values)) for values in itertools.product(*grid.values())]
    if default not in combos:
        combos.append(default)
    results: dict[Combo, tuple[float, float]] = {}
    runs: dict[Combo, list[float]] = {}
    for combo in combos:
        runs[combo], seconds = evaluate(ALGORITHMS[name].solve, combo)
        results[combo] = (statistics.fmean(runs[combo]), seconds)
        print(f"{name} {dict(combo)}: {results[combo][0]:.4f}, {seconds:.1f} s")
        sys.stdout.flush()
    differences = {combo: paired_difference(runs[default], runs[combo]) for combo in combos}
    best = choose(results, default)
    adopted = best if beyond_noise(*differences[best]) else default
    return Tuning(results, differences, default, best, adopted)


def main() -> None:
    rows: list[list[Any]] = []
    for name in GRIDS:
        tuning = tune(name)
        for combo, (length, seconds) in tuning.results.items():
            label = " ".join(f"{key}={value}" for key, value in combo)
            difference, error = tuning.differences[combo]
            marks = [
                mark
                for mark, marked in (
                    ("default", tuning.default),
                    ("best", tuning.best),
                    ("adopted", tuning.adopted),
                )
                if combo == marked
            ]
            rows.append(
                [
                    name,
                    label,
                    f"{length:.6f}",
                    f"{seconds:.3f}",
                    f"{difference:.3f}",
                    f"{error:.3f}",
                    " ".join(marks),
                ]
            )
        difference, error = tuning.differences[tuning.best]
        print(
            f"{name}: podrazumijevano {dict(tuning.default)}, najbolje {dict(tuning.best)} "
            f"(razlika {difference:.3f} % ± {error:.3f} %), usvojeno {dict(tuning.adopted)}"
        )
    with RESULTS.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            ["algo", "params", "mean_length", "time_s", "diff_pct", "diff_se_pct", "mark"]
        )
        writer.writerows(rows)


if __name__ == "__main__":
    main()
