"""Testovi komandne linije (`python -m tsp`)."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent


def run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "tsp", *args],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
    )


def check_summary(lines: list[str], n: int) -> None:
    assert lines[-3].startswith("ruta: ")
    assert sorted(int(part) for part in lines[-3].split()[1:]) == list(range(n))
    assert lines[-2].startswith("dužina: ")
    assert float(lines[-2].split()[1]) > 0
    assert lines[-1].startswith("vrijeme: ")
    assert lines[-1].endswith(" s")


def test_cli_solves() -> None:
    result = run_cli("--algo", "nearest_neighbor", "--n", "6", "--seed", "1")
    assert result.returncode == 0, result.stderr
    lines = result.stdout.splitlines()
    assert len(lines) == 3
    check_summary(lines, 6)


def test_cli_example_trace() -> None:
    result = run_cli("--algo", "held_karp", "--example", "--trace")
    assert result.returncode == 0, result.stderr
    lines = result.stdout.splitlines()
    assert any(" subset " in line for line in lines)
    assert any(" done " in line for line in lines)
    assert all(line.startswith("[L") for line in lines[:-3])
    check_summary(lines, 5)


def test_cli_param() -> None:
    result = run_cli("--algo", "ant_colony", "--n", "8", "--param", "iterations=3")
    assert result.returncode == 0, result.stderr
    check_summary(result.stdout.splitlines(), 8)


def test_cli_unknown_param() -> None:
    result = run_cli("--algo", "nearest_neighbor", "--n", "6", "--param", "cooling=0.9")
    assert result.returncode == 2
    assert "cooling" in result.stderr


def test_cli_bad_param_value() -> None:
    result = run_cli("--algo", "simulated_annealing", "--n", "8", "--param", "cooling=2")
    assert result.returncode == 2
    assert "cooling" in result.stderr
    assert "Traceback" not in result.stderr


def test_cli_fractional_count_param() -> None:
    for algo, param in (
        ("ant_colony", "ants=2.5"),
        ("ant_colony", "iterations=2.5"),
        ("simulated_annealing", "moves_per_temp=2.5"),
        ("nearest_neighbor", "start=1.5"),
    ):
        for extra in ((), ("--trace",)):
            result = run_cli("--algo", algo, "--n", "8", "--param", param, *extra)
            assert result.returncode == 2
            assert "cijeli broj" in result.stderr
            assert result.stdout == ""


def test_cli_non_numeric_param() -> None:
    result = run_cli("--algo", "simulated_annealing", "--n", "8", "--param", "cooling=brzo")
    assert result.returncode == 2
    assert "Traceback" not in result.stderr


def test_cli_refuses_large_exact() -> None:
    result = run_cli("--algo", "held_karp", "--n", "26")
    assert result.returncode == 2
    assert "22" in result.stderr
    assert "--force" in result.stderr


def test_cli_file() -> None:
    result = run_cli("--algo", "two_opt", "--file", "tests/data/tiny.tsp")
    assert result.returncode == 0, result.stderr
    check_summary(result.stdout.splitlines(), 5)


def test_cli_metric_not_allowed_with_file() -> None:
    result = run_cli("--algo", "two_opt", "--file", "tests/data/tiny.tsp", "--metric", "haversine")
    assert result.returncode == 2


def test_cli_missing_file() -> None:
    result = run_cli("--algo", "two_opt", "--file", "tests/data/nema.tsp")
    assert result.returncode == 2
    assert "Traceback" not in result.stderr


def test_cli_requires_one_source() -> None:
    assert run_cli("--algo", "two_opt").returncode == 2
    assert run_cli("--algo", "two_opt", "--n", "5", "--example").returncode == 2
