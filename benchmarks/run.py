"""Mjerenja vremena, rasta, memorije i kvaliteta rješenja.

    python -m benchmarks.run            puno mjerenje
    python -m benchmarks.run --quick    najmanje veličine, po 2 instance, bez TSPLIB-a
    python -m benchmarks.run --only IME ponavlja mjerenje jedne heuristike i upisuje ga
                                        u postojeće rezultate (može se ponoviti)

Izlaz: `web/data/benchmarks.json` (za stranicu) i `benchmarks/results.csv` (za izvještaj).
Metodologija je opisana u README-u, u odjeljku „Rezultati mjerenja”.
"""

import argparse
import csv
import datetime
import inspect
import itertools
import json
import math
import os
import platform
import statistics
import sys
import time
import tracemalloc
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from benchmarks import fetch_tsplib
from tsp import tsplib
from tsp.core import Instance, Tour, random_instance
from tsp.registry import ALGORITHMS

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_JSON = ROOT / "web" / "data" / "benchmarks.json"
DEFAULT_CSV = ROOT / "benchmarks" / "results.csv"

# Sjemena instanci u mjerenjima: 1000 do 4999 (podešavanje koristi 5000 i više).
SEED_BASE = 1000
MEMORY_LIMIT_BYTES = 2 * 1024**3
EXACT_SAFETY_MAX_N = 40
HEURISTICS: tuple[str, ...] = tuple(name for name, info in ALGORITHMS.items() if not info.exact)

# Polja koja određuju red u svakoj listi JSON-a; po njima se spajaju djelimična mjerenja.
JSON_KEYS: dict[str, tuple[str, ...]] = {
    "time": ("algo", "n"),
    "growth": ("algo", "kind", "n_from", "n_to"),
    "memory": ("algo", "n"),
    "two_opt": ("n",),
    "quality_small": ("algo", "n"),
    "quality_tsplib": ("algo", "instance"),
}
CSV_HEADER: list[str] = ["section", "algo", "n", "instance", "metric", "value"]


@dataclass(frozen=True)
class Config:
    """Obim jednog mjerenja."""

    instances: int  # broj instanci po paru (algoritam, n)
    slow_instances: int  # broj instanci kad jedno pokretanje traje duže od slow_run_s
    slow_run_s: float
    min_repeat_s: float  # pokretanje se ponavlja dok ukupno vrijeme ne pređe ovoliko
    exact_limit_s: float  # najduže dozvoljeno pokretanje tačnog algoritma
    exact_max_n: int | None  # dodatna gornja granica za tačne algoritme (kratko mjerenje)
    heuristic_sizes: tuple[int, ...]
    large_sizes: tuple[int, ...]  # dodatne veličine za najbližeg susjeda i MST
    ant_colony_max_n: int
    exponent_min_n: int  # veličine ispod ove ne ulaze u izmjereni eksponent
    quality_max_n: int | None  # gornja granica za kvalitet na malim instancama
    quality_seeds: int  # broj sjemena po instanci za algoritme sa slučajnošću
    use_tsplib: bool


FULL = Config(
    instances=10,
    slow_instances=3,
    slow_run_s=10.0,
    min_repeat_s=0.2,
    exact_limit_s=60.0,
    exact_max_n=None,
    heuristic_sizes=(10, 20, 50, 100, 200, 500),
    large_sizes=(1000, 2000),
    ant_colony_max_n=200,
    exponent_min_n=50,
    quality_max_n=None,
    quality_seeds=10,
    use_tsplib=True,
)

QUICK = Config(
    instances=2,
    slow_instances=2,
    slow_run_s=10.0,
    min_repeat_s=0.01,
    exact_limit_s=1.0,
    exact_max_n=7,
    heuristic_sizes=(10, 20),
    large_sizes=(),
    ant_colony_max_n=20,
    exponent_min_n=10,
    quality_max_n=6,
    quality_seeds=2,
    use_tsplib=False,
)


def log(message: str) -> None:
    """Poruka o napretku, na stderr."""
    print(message, file=sys.stderr, flush=True)


def time_solve(
    solve: Callable[..., Tour], instance: Instance, min_repeat_s: float, **params: Any
) -> tuple[float, Tour]:
    """Najmanje vrijeme jednog pokretanja; ponavlja dok ukupno ne pređe min_repeat_s."""
    best = math.inf
    total = 0.0
    while True:
        started = time.perf_counter()
        tour = solve(instance, **params)
        elapsed = time.perf_counter() - started
        best = min(best, elapsed)
        total += elapsed
        if total >= min_repeat_s:
            return best, tour


def gap_percent(length: float, optimum: float) -> float:
    """Odstupanje od optimuma u procentima."""
    if optimum <= 0:
        return 0.0
    return (length / optimum - 1.0) * 100.0


def mean_std(values: list[float]) -> tuple[float, float]:
    """Prosjek i standardno odstupanje (0 za jednu vrijednost)."""
    return statistics.fmean(values), statistics.pstdev(values) if len(values) > 1 else 0.0


def log_slope(points: Sequence[tuple[float, float]]) -> float:
    """Nagib prave kroz tačke (log x, log y), metodom najmanjih kvadrata."""
    xs = [math.log(x) for x, _ in points]
    ys = [math.log(y) for _, y in points]
    mean_x = statistics.fmean(xs)
    mean_y = statistics.fmean(ys)
    return sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys)) / sum(
        (x - mean_x) ** 2 for x in xs
    )


def merge_rows[Row](old: Sequence[Row], new: Sequence[Row], key: Callable[[Row], Any]) -> list[Row]:
    """Stari redovi, u kojima su oni sa istim ključem zamijenjeni novim; novi ključevi idu na kraj."""
    fresh = {key(row): row for row in new}
    return [fresh.pop(key(row), row) for row in old] + list(fresh.values())


def machine_meta() -> dict[str, str]:
    """Računar i verzija Pythona na kojima se mjeri."""
    return {
        "machine": f"{platform.platform()}, {platform.machine()}, {os.cpu_count()} jezgara",
        "python": f"{platform.python_implementation()} {platform.python_version()}",
    }


def default_params() -> dict[str, dict[str, Any]]:
    """Podrazumijevane vrijednosti parametara svakog algoritma, iz potpisa solve()."""
    result: dict[str, dict[str, Any]] = {}
    for name, info in ALGORITHMS.items():
        signature = inspect.signature(info.solve)
        result[name] = {
            key: parameter.default
            for key, parameter in signature.parameters.items()
            if parameter.default is not inspect.Parameter.empty
        }
    return result


class Benchmark:
    """Jedno mjerenje: skuplja redove za JSON i CSV."""

    def __init__(self, config: Config, only: frozenset[str] = frozenset()) -> None:
        self.config = config
        # Prazan skup znači sve algoritme; inače se mjere samo navedeni.
        self.only = only
        self.time_rows: list[dict[str, Any]] = []
        self.growth_rows: list[dict[str, Any]] = []
        self.memory_rows: list[dict[str, Any]] = []
        self.two_opt_rows: list[dict[str, Any]] = []
        self.quality_small_rows: list[dict[str, Any]] = []
        self.quality_tsplib_rows: list[dict[str, Any]] = []
        self.csv_rows: list[tuple[str, str, int, str, str, float]] = []
        self.optimum_cache: dict[tuple[int, int], float] = {}
        self.exact_max_n: dict[str, int] = {}

    def selected(self, name: str) -> bool:
        """Da li se algoritam mjeri u ovom pokretanju."""
        return not self.only or name in self.only

    def adopt(self, previous: dict[str, Any]) -> None:
        """Iz ranijih rezultata preuzima najveće n tačnih algoritama (za veličine kvaliteta)."""
        for row in previous["time"]:
            if ALGORITHMS[row["algo"]].exact:
                name = row["algo"]
                self.exact_max_n[name] = max(self.exact_max_n.get(name, 0), row["n"])

    def sizes_of(self, name: str) -> list[int]:
        """Veličine na kojima se mjeri heuristika."""
        sizes = list(self.config.heuristic_sizes)
        if name in ("nearest_neighbor", "mst_approx"):
            sizes += list(self.config.large_sizes)
        if name == "ant_colony":
            sizes = [n for n in sizes if n <= self.config.ant_colony_max_n]
        return sizes

    # --- vrijeme ---

    def time_size(self, name: str, n: int) -> dict[str, Any]:
        """Medijana, najmanje i najveće vrijeme za par (algoritam, n)."""
        info = ALGORITHMS[name]
        times: list[float] = []
        wanted = self.config.instances
        index = 0
        while index < wanted:
            seed = SEED_BASE + index
            instance = random_instance(n, seed)
            elapsed, tour = time_solve(info.solve, instance, self.config.min_repeat_s)
            times.append(elapsed)
            self.csv_rows.append(("time", name, n, str(seed), "time_s", elapsed))
            if info.exact:
                self.optimum_cache[(n, seed)] = tour.length
            if elapsed > self.config.slow_run_s:
                wanted = min(wanted, self.config.slow_instances)
            index += 1
        row = {
            "algo": name,
            "n": n,
            "median_s": statistics.median(times),
            "min_s": min(times),
            "max_s": max(times),
            "instances": len(times),
        }
        log(f"vrijeme {name} n={n}: medijana {row['median_s']:.4g} s ({len(times)} instanci)")
        return row

    def time_exact(self, name: str) -> None:
        """Tačan algoritam od n = 4 naviše, dok pokretanje staje u vrijeme i memoriju."""
        limit = self.config.exact_limit_s
        previous: float | None = None
        n = 4
        while n <= EXACT_SAFETY_MAX_N:
            row = self.time_size(name, n)
            median = row["median_s"]
            if median > limit:
                break  # ova veličina je preko granice i ne ulazi u rezultate
            self.time_rows.append(row)
            self.exact_max_n[name] = n
            if self.config.exact_max_n is not None and n >= self.config.exact_max_n:
                break
            # Procjena sljedeće veličine iz posljednjeg odnosa rasta.
            if previous is not None and previous > 1e-4 and median * (median / previous) > limit:
                break
            # Held-Karp: tabela cijena (8 bajtova) i prethodnika (1 bajt) po stanju.
            if name == "held_karp" and 9 * (n + 1) * 2 ** (n + 1) > MEMORY_LIMIT_BYTES:
                break
            previous = median
            n += 1

    def time_all(self) -> None:
        """Vrijeme svih algoritama i izmjereni rast."""
        for name, info in ALGORITHMS.items():
            if not self.selected(name):
                continue
            if info.exact:
                self.time_exact(name)
                continue
            for n in self.sizes_of(name):
                self.time_rows.append(self.time_size(name, n))
        self.compute_growth()

    def compute_growth(self) -> None:
        """Odnos t(n+1)/t(n) za tačne algoritme, nagib u log-log prikazu za ostale."""
        for name, info in ALGORITHMS.items():
            rows = sorted((r for r in self.time_rows if r["algo"] == name), key=lambda r: r["n"])
            if info.exact:
                for low, high in itertools.pairwise(rows):
                    # Ispod 0,1 ms odnos je šum mjerenja.
                    if low["median_s"] >= 1e-4:
                        self.add_growth(
                            name, "ratio", high["median_s"] / low["median_s"], low["n"], high["n"]
                        )
                continue
            rows = [r for r in rows if r["n"] >= self.config.exponent_min_n and r["median_s"] > 0]
            if len(rows) < 2:
                continue
            slope = log_slope([(r["n"], r["median_s"]) for r in rows])
            self.add_growth(name, "exponent", slope, rows[0]["n"], rows[-1]["n"])

    def add_growth(self, name: str, kind: str, value: float, n_from: int, n_to: int) -> None:
        self.growth_rows.append(
            {"algo": name, "kind": kind, "value": value, "n_from": n_from, "n_to": n_to}
        )
        self.csv_rows.append(("growth", name, n_to, f"from_{n_from}", kind, value))

    # --- memorija ---

    def measure_memory(self) -> None:
        """Vršna memorija Held-Karpa (tracemalloc), u posebnom pokretanju."""
        if not self.selected("held_karp"):
            return
        solve = ALGORITHMS["held_karp"].solve
        for n in range(4, self.exact_max_n.get("held_karp", 3) + 1):
            instance = random_instance(n, SEED_BASE)
            tracemalloc.start()
            solve(instance)
            peak = tracemalloc.get_traced_memory()[1]
            tracemalloc.stop()
            peak_mb = peak / 1024**2
            self.memory_rows.append({"algo": "held_karp", "n": n, "peak_mb": peak_mb})
            self.csv_rows.append(("memory", "held_karp", n, str(SEED_BASE), "peak_mb", peak_mb))
        log("memorija held_karp: gotovo")

    # --- brojači 2-opta ---

    def count_two_opt(self) -> None:
        """Prosječan broj prolaza i zamjena 2-opta po veličini."""
        if not self.selected("two_opt"):
            return
        steps = ALGORITHMS["two_opt"].steps
        for n in self.config.heuristic_sizes:
            passes: list[float] = []
            swaps: list[float] = []
            for index in range(self.config.instances):
                instance = random_instance(n, SEED_BASE + index)
                last: dict[str, Any] = {}
                for last in steps(instance, detail="summary", minor_budget=1, key_budget=1):
                    pass
                passes.append(last["passes"])
                swaps.append(last["swaps"])
            row = {"n": n, "passes": statistics.fmean(passes), "swaps": statistics.fmean(swaps)}
            self.two_opt_rows.append(row)
            self.csv_rows.append(("two_opt", "two_opt", n, "mean", "passes", row["passes"]))
            self.csv_rows.append(("two_opt", "two_opt", n, "mean", "swaps", row["swaps"]))
        log("brojači two_opt: gotovo")

    # --- broj operacija ---

    def count_work(self) -> None:
        """Prosječan broj osnovnih operacija (`work`) heuristika i njegov eksponent rasta.

        Broj operacija ne zavisi od računara, pa pokazuje koliko izmjereni eksponent
        vremena duguje algoritmu, a koliko računaru. Ide samo u CSV.
        """
        for name in HEURISTICS:
            if not self.selected(name):
                continue
            steps = ALGORITHMS[name].steps
            points: list[tuple[float, float]] = []
            for n in self.sizes_of(name):
                works: list[float] = []
                for index in range(self.config.instances):
                    instance = random_instance(n, SEED_BASE + index)
                    last: dict[str, Any] = {}
                    for last in steps(instance, detail="summary", minor_budget=1, key_budget=1):
                        pass
                    works.append(last["work"])
                mean = statistics.fmean(works)
                self.csv_rows.append(("work", name, n, "mean", "work", mean))
                if n >= self.config.exponent_min_n:
                    points.append((n, mean))
            if len(points) >= 2:
                label = f"from_{int(points[0][0])}"
                self.csv_rows.append(
                    ("growth", name, int(points[-1][0]), label, "work_exponent", log_slope(points))
                )
            log(f"broj operacija {name}: gotovo")

    # --- kvalitet ---

    def heuristic_gaps(self, name: str, instance: Instance, optimum: float) -> list[float]:
        """Odstupanja jednog algoritma na jednoj instanci (više sjemena ako ima slučajnosti)."""
        info = ALGORITHMS[name]
        if not info.randomized:
            return [gap_percent(info.solve(instance).length, optimum)]
        return [
            gap_percent(info.solve(instance, seed=seed).length, optimum)
            for seed in range(self.config.quality_seeds)
        ]

    def quality_small(self) -> None:
        """Odstupanje heuristika od optimuma koji je izračunao Held-Karp."""
        top = self.exact_max_n.get("held_karp", 0)
        if self.config.quality_max_n is not None:
            top = min(top, self.config.quality_max_n)
        held_karp = ALGORITHMS["held_karp"].solve
        for n in range(6, top + 1, 2):
            instances: list[tuple[int, Instance, float]] = []
            for index in range(self.config.instances):
                seed = SEED_BASE + index
                instance = random_instance(n, seed)
                if (n, seed) not in self.optimum_cache:
                    self.optimum_cache[(n, seed)] = held_karp(instance).length
                instances.append((seed, instance, self.optimum_cache[(n, seed)]))
            for name in HEURISTICS:
                if not self.selected(name):
                    continue
                gaps: list[float] = []
                for seed, instance, optimum in instances:
                    found = self.heuristic_gaps(name, instance, optimum)
                    gaps += found
                    self.csv_rows.append(
                        ("quality_small", name, n, str(seed), "gap_pct", statistics.fmean(found))
                    )
                gap_mean, gap_std = mean_std(gaps)
                self.quality_small_rows.append(
                    {"algo": name, "n": n, "gap_mean": gap_mean, "gap_std": gap_std}
                )
            log(f"kvalitet (mali) n={n}: gotovo")

    def quality_tsplib(self) -> None:
        """Odstupanje heuristika od objavljenog optimuma na TSPLIB instancama."""
        if not self.config.use_tsplib:
            return
        for instance_name, optimum in fetch_tsplib.OPTIMA.items():
            path = fetch_tsplib.instance_path(instance_name)
            if not path.exists():
                log(f"TSPLIB {instance_name}: fajl nije preuzet, preskačem")
                continue
            instance = tsplib.load(path)
            for name in HEURISTICS:
                if not self.selected(name):
                    continue
                info = ALGORITHMS[name]
                gaps: list[float] = []
                times: list[float] = []
                seeds = range(self.config.quality_seeds) if info.randomized else [None]
                for seed in seeds:
                    params = {} if seed is None else {"seed": seed}
                    # Sa slučajnošću svako sjeme daje drugo pokretanje, pa se ne ponavlja.
                    repeat = self.config.min_repeat_s if seed is None else 0.0
                    elapsed, tour = time_solve(info.solve, instance, repeat, **params)
                    gaps.append(gap_percent(tour.length, optimum))
                    times.append(elapsed)
                    label = instance_name if seed is None else f"{instance_name}/seed{seed}"
                    self.csv_rows.append(
                        ("quality_tsplib", name, instance.n, label, "gap_pct", gaps[-1])
                    )
                    self.csv_rows.append(
                        ("quality_tsplib", name, instance.n, label, "time_s", elapsed)
                    )
                gap_mean, gap_std = mean_std(gaps)
                self.quality_tsplib_rows.append(
                    {
                        "algo": name,
                        "instance": instance_name,
                        "n": instance.n,
                        "optimum": optimum,
                        "gap_mean": gap_mean,
                        "gap_std": gap_std,
                        "time_s": statistics.fmean(times),
                    }
                )
                log(f"kvalitet (TSPLIB) {instance_name} {name}: {gap_mean:.2f} %")

    # --- izlaz ---

    def to_json(self) -> dict[str, Any]:
        """Sadržaj fajla benchmarks.json."""
        return {
            "meta": {
                **machine_meta(),
                "date": datetime.date.today().isoformat(),
                "params": default_params(),
            },
            "time": self.time_rows,
            "growth": self.growth_rows,
            "memory": self.memory_rows,
            "two_opt": self.two_opt_rows,
            "quality_small": self.quality_small_rows,
            "quality_tsplib": self.quality_tsplib_rows,
        }

    def csv_table(self) -> list[list[str]]:
        """Redovi CSV fajla, bez zaglavlja."""
        return [
            [section, algo, str(n), instance, metric, f"{value:.9g}"]
            for section, algo, n, instance, metric, value in self.csv_rows
        ]


def read_csv(path: Path) -> list[list[str]]:
    """Redovi postojećeg CSV fajla, bez zaglavlja."""
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.reader(handle))[1:]


def write(json_path: Path, csv_path: Path, data: dict[str, Any], table: list[list[str]]) -> None:
    """Upisuje JSON i CSV."""
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(CSV_HEADER)
        writer.writerows(table)


def run(config: Config, json_path: Path, csv_path: Path, only: Sequence[str] = ()) -> None:
    """Mjerenje, redom: vrijeme, memorija, brojači 2-opta, broj operacija, kvalitet.

    Uz `only` se mjere samo navedene heuristike, a njihovi redovi zamjenjuju stare u
    postojećim fajlovima; ostali redovi ostaju netaknuti.
    """
    benchmark = Benchmark(config, frozenset(only))
    previous: dict[str, Any] | None = None
    if only:
        previous = json.loads(json_path.read_text(encoding="utf-8"))
        for key, value in machine_meta().items():
            if previous["meta"][key] != value:
                raise SystemExit(
                    f"--only: postojeći rezultati su mjereni drugdje ({key}: "
                    f"{previous['meta'][key]}), pa se vremena ne mogu miješati; "
                    "pokreni puno mjerenje"
                )
        benchmark.adopt(previous)
    benchmark.time_all()
    benchmark.measure_memory()
    benchmark.count_two_opt()
    benchmark.count_work()
    benchmark.quality_small()
    benchmark.quality_tsplib()
    data = benchmark.to_json()
    table = benchmark.csv_table()
    if previous is not None:
        for section, fields in JSON_KEYS.items():
            data[section] = merge_rows(
                previous[section], data[section], lambda row, f=fields: tuple(row[k] for k in f)
            )
        table = merge_rows(read_csv(csv_path), table, lambda row: tuple(row[:5]))
    write(json_path, csv_path, data, table)
    log(f"upisano: {json_path} i {csv_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Mjerenja algoritama za trgovačkog putnika.")
    parser.add_argument("--quick", action="store_true", help="kratko mjerenje za provjeru")
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON, help="izlazni JSON")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="izlazni CSV")
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        choices=HEURISTICS,
        metavar="IME",
        help="ponovi mjerenje samo ove heuristike i upiši ga u postojeće rezultate",
    )
    args = parser.parse_args()
    run(QUICK if args.quick else FULL, args.json, args.csv, args.only)


if __name__ == "__main__":
    main()
