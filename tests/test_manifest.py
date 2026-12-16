"""Test spiska Python fajlova koji stranica učitava."""

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

from tsp.registry import ALGORITHMS

ROOT = Path(__file__).parent.parent
SCRIPT = ROOT / "tools" / "build_manifest.py"


def run_script(*args: str) -> int:
    result = subprocess.run(
        [sys.executable, str(SCRIPT), *args], check=False, capture_output=True, text=True
    )
    return result.returncode


def test_manifest_is_current(tmp_path: Path) -> None:
    assert run_script("--check") == 0
    shutil.copytree(ROOT / "tsp", tmp_path / "tsp", ignore=shutil.ignore_patterns("__pycache__"))
    manifest = tmp_path / "web" / "js" / "engine" / "py-files.json"
    manifest.parent.mkdir(parents=True)
    shutil.copy(ROOT / "web" / "js" / "engine" / "py-files.json", manifest)
    registry = tmp_path / "web" / "data" / "registry.json"
    registry.parent.mkdir(parents=True)
    shutil.copy(ROOT / "web" / "data" / "registry.json", registry)
    assert run_script("--check", "--root", str(tmp_path)) == 0
    (tmp_path / "tsp" / "fake.py").write_text("", encoding="utf-8")
    assert run_script("--check", "--root", str(tmp_path)) == 1
    (tmp_path / "tsp" / "fake.py").unlink()
    assert run_script("--check", "--root", str(tmp_path)) == 0
    registry.write_text("{}\n", encoding="utf-8")
    assert run_script("--check", "--root", str(tmp_path)) == 1


def test_manifest_content() -> None:
    files = json.loads((ROOT / "web" / "js" / "engine" / "py-files.json").read_text("utf-8"))
    assert files == sorted(files)
    assert "tsp/core.py" in files
    assert "tsp/algorithms/held_karp.py" in files
    assert all(name.startswith("tsp/") and name.endswith(".py") for name in files)


def test_registry_content() -> None:
    registry = json.loads((ROOT / "web" / "data" / "registry.json").read_text("utf-8"))
    assert [entry["name"] for entry in registry["algorithms"]] == list(ALGORITHMS)
    for entry in registry["algorithms"]:
        info = ALGORITHMS[entry["name"]]
        assert entry == {
            "name": info.name,
            "title": info.title,
            "group": info.group,
            "exact": info.exact,
            "randomized": info.randomized,
        }
    assert set(registry["defaults"]) == set(ALGORITHMS)
    assert registry["defaults"]["ant_colony"]["rho"] == 0.3
    assert registry["defaults"]["nearest_neighbor"] == {"start": 0}
    assert registry["defaults"]["brute_force"] == {}
    school = registry["school"]
    assert school["names"] == ["A", "B", "C", "D", "E"]
    assert len(school["points"]) == 5
    assert sorted(school["optimal"]["order"]) == [0, 1, 2, 3, 4]
    assert math.isclose(school["optimal"]["length"], 20.58, abs_tol=0.01)
