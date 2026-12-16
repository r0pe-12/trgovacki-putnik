"""Testovi mjerenja: TSPLIB podaci, kratko mjerenje i slike."""

import json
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


def test_tune_choose_respects_time_budget() -> None:
    default = (("cooling", 0.98),)
    results = {
        default: (5.0, 10.0),
        (("cooling", 0.95),): (5.2, 4.0),
        (("cooling", 0.99),): (4.8, 19.0),
        (("cooling", 0.999),): (4.5, 21.0),  # najkraća ruta, ali preko dvostrukog vremena
    }
    assert tune.choose(results, default) == (("cooling", 0.99),)


def test_tune_default_combo_is_in_grid() -> None:
    for name, grid in tune.GRIDS.items():
        combo = tune.default_combo(name)
        assert [key for key, _ in combo] == list(grid)
        assert tune.to_params(combo, 10)
