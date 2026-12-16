"""Testovi mjerenja: TSPLIB podaci, kratko mjerenje i slike."""

import csv
import inspect
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from benchmarks import fetch_tsplib, tune
from tsp import tsplib
from tsp.core import tour_length
from tsp.registry import ALGORITHMS

ROOT = Path(__file__).parent.parent


@pytest.mark.parametrize("name", fetch_tsplib.WITH_OPT_TOUR)
def test_published_opt_tour_length(name: str) -> None:
    if not (fetch_tsplib.instance_path(name).exists() and fetch_tsplib.tour_path(name).exists()):
        pytest.skip("TSPLIB fajlovi nisu preuzeti (python -m benchmarks.fetch_tsplib)")
    instance = tsplib.load(fetch_tsplib.instance_path(name))
    order = tsplib.load_tour(fetch_tsplib.tour_path(name))
    assert len(order) == instance.n
    assert tour_length(instance, order) == fetch_tsplib.OPTIMA[name]


def test_berlin52_opt_tour() -> None:
    if not fetch_tsplib.tour_path("berlin52").exists():
        pytest.skip("TSPLIB fajlovi nisu preuzeti (python -m benchmarks.fetch_tsplib)")
    instance = tsplib.load(fetch_tsplib.instance_path("berlin52"))
    assert tour_length(instance, tsplib.load_tour(fetch_tsplib.tour_path("berlin52"))) == 7542


@pytest.fixture(scope="module")
def quick_json(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Kratko mjerenje u privremenom folderu; dijele ga testovi šeme i slika."""
    folder = tmp_path_factory.mktemp("quick")
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "benchmarks.run",
            "--quick",
            "--json",
            str(folder / "benchmarks.json"),
            "--csv",
            str(folder / "results.csv"),
        ],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return folder / "benchmarks.json"


SCHEMA: dict[str, set[str]] = {
    "time": {"algo", "n", "median_s", "min_s", "max_s", "instances"},
    "growth": {"algo", "kind", "value", "n_from", "n_to"},
    "memory": {"algo", "n", "peak_mb"},
    "two_opt": {"n", "passes", "swaps"},
    "quality_small": {"algo", "n", "gap_mean", "gap_std"},
    "quality_tsplib": {"algo", "instance", "n", "optimum", "gap_mean", "gap_std", "time_s"},
}


def test_quick_run_schema(quick_json: Path) -> None:
    data = json.loads(quick_json.read_text(encoding="utf-8"))
    assert set(data) == {"meta", *SCHEMA}
    assert set(data["meta"]) == {"machine", "python", "date", "params"}
    assert data["meta"]["params"]["simulated_annealing"]["cooling"] > 0
    for key, fields in SCHEMA.items():
        assert isinstance(data[key], list)
        for row in data[key]:
            assert set(row) == fields
    assert data["time"]
    assert data["quality_small"]
    assert {row["algo"] for row in data["time"]} == set(ALGORITHMS)
    assert all(row["gap_mean"] >= -1e-9 for row in data["quality_small"])
    assert all(row["kind"] in ("exponent", "ratio") for row in data["growth"])
    assert (quick_json.parent / "results.csv").read_text(encoding="utf-8").startswith("section,")


def test_quick_run_records_work(quick_json: Path) -> None:
    with (quick_json.parent / "results.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    heuristics = {name for name, info in ALGORITHMS.items() if not info.exact}
    work = [row for row in rows if row["section"] == "work"]
    assert {row["algo"] for row in work} == heuristics
    assert all(float(row["value"]) > 0 for row in work)
    exponents = {
        row["algo"]: float(row["value"]) for row in rows if row["metric"] == "work_exponent"
    }
    assert set(exponents) == heuristics
    # Najbliži susjed čita n(n−1)/2 udaljenosti: između n = 10 i 20 eksponent je log2(190 / 45).
    assert exponents["nearest_neighbor"] == pytest.approx(math.log2(190 / 45))


def test_only_replaces_rows_of_one_algorithm(quick_json: Path, tmp_path: Path) -> None:
    json_path = tmp_path / "benchmarks.json"
    csv_path = tmp_path / "results.csv"
    shutil.copy(quick_json, json_path)
    shutil.copy(quick_json.parent / "results.csv", csv_path)
    before = json.loads(json_path.read_text(encoding="utf-8"))
    # Lažna stara vrijednost: poslije djelimičnog mjerenja mora nestati.
    for row in before["time"]:
        if row["algo"] in ("ant_colony", "two_opt"):
            row["median_s"] = -1.0
    json_path.write_text(json.dumps(before), encoding="utf-8")
    command = [sys.executable, "-m", "benchmarks.run", "--quick", "--only", "ant_colony"]
    command += ["--json", str(json_path), "--csv", str(csv_path)]
    result = subprocess.run(command, cwd=ROOT, check=False, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    after = json.loads(json_path.read_text(encoding="utf-8"))
    for key in SCHEMA:
        assert len(after[key]) == len(before[key])
        for old, new in zip(before[key], after[key], strict=True):
            if old.get("algo") != "ant_colony":
                assert new == old
    times = {row["algo"]: row["median_s"] for row in after["time"]}
    assert times["ant_colony"] > 0
    assert times["two_opt"] == -1.0
    old_csv = (quick_json.parent / "results.csv").read_text(encoding="utf-8").splitlines()
    new_csv = csv_path.read_text(encoding="utf-8").splitlines()
    assert [line.rsplit(",", 1)[0] for line in new_csv] == [
        line.rsplit(",", 1)[0] for line in old_csv
    ]
    assert [line for line in new_csv if ",ant_colony," not in line] == [
        line for line in old_csv if ",ant_colony," not in line
    ]


def test_only_rejects_exact_algorithm(tmp_path: Path) -> None:
    command = [sys.executable, "-m", "benchmarks.run", "--quick", "--only", "held_karp"]
    command += ["--json", str(tmp_path / "b.json"), "--csv", str(tmp_path / "r.csv")]
    result = subprocess.run(command, cwd=ROOT, check=False, capture_output=True, text=True)
    assert result.returncode == 2


def test_tune_choose_respects_time_budget() -> None:
    default = (("cooling", 0.98),)
    results = {
        default: (5.0, 10.0),
        (("cooling", 0.95),): (5.2, 4.0),
        (("cooling", 0.99),): (4.8, 19.0),
        (("cooling", 0.999),): (4.5, 21.0),  # najkraća ruta, ali preko dvostrukog vremena
    }
    assert tune.choose(results, default) == (("cooling", 0.99),)


def test_tune_adopts_only_beyond_noise() -> None:
    base = [10.0, 20.0, 30.0, 40.0]
    # Razlike +1 %, −1 %, +1 %, −1 %: prosjek 0, pa nema šta da se usvoji.
    difference, error = tune.paired_difference(base, [10.1, 19.8, 30.3, 39.6])
    assert difference == pytest.approx(0.0, abs=1e-9)
    assert error > 0
    assert not tune.beyond_noise(difference, error)
    # Svako pokretanje kraće za oko 5 %: razlika je daleko iznad šuma.
    difference, error = tune.paired_difference(base, [9.5, 19.1, 28.4, 38.0])
    assert difference == pytest.approx(-4.958, abs=1e-3)
    assert tune.beyond_noise(difference, error)
    # Duža ruta se nikad ne usvaja, ma koliko razlika bila pouzdana.
    assert not tune.beyond_noise(*tune.paired_difference(base, [10.5, 21.0, 31.5, 42.0]))


def test_tune_default_combo_is_in_grid() -> None:
    for name, grid in tune.GRIDS.items():
        combo = tune.default_combo(name)
        assert [key for key, _ in combo] == list(grid)
        assert tune.to_params(combo, 10)


def test_figures_from_quick(quick_json: Path, tmp_path: Path) -> None:
    from benchmarks import figures

    created = {path.name for path in figures.build(quick_json, tmp_path)}
    for name in (
        "vrijeme_tacni",
        "vrijeme_heuristike",
        "memorija_held_karp",
        "kvalitet_mali",
        "skolski_primjer_rute",
    ):
        for extension in ("pdf", "png"):
            assert f"{name}.{extension}" in created
            assert (tmp_path / f"{name}.{extension}").stat().st_size > 1000
    # Kratko mjerenje nema TSPLIB podatke, pa slike koje od njih zavise ne nastaju.
    assert "kvalitet_tsplib.pdf" not in created
    assert "berlin52_rute.pdf" not in created


def test_tuned_defaults_match_in_solve_and_steps() -> None:
    for info in ALGORITHMS.values():
        solve = inspect.signature(info.solve).parameters
        steps = inspect.signature(info.steps).parameters
        for key, parameter in solve.items():
            if parameter.default is not inspect.Parameter.empty:
                assert steps[key].default == parameter.default, (info.name, key)
    # Kolonija mrava: usvojeno podešavanjem (benchmarks/tune.py); kaljenje: vrijednosti iz speca.
    aco = inspect.signature(ALGORITHMS["ant_colony"].solve).parameters
    assert (aco["distance_weight"].default, aco["rho"].default) == (5.0, 0.3)
    sa = inspect.signature(ALGORITHMS["simulated_annealing"].solve).parameters
    assert (sa["cooling"].default, sa["moves_per_temp"].default) == (0.98, None)
