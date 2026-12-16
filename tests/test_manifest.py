"""Test spiska Python fajlova koji stranica učitava."""

import json
import shutil
import subprocess
import sys
from pathlib import Path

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
    assert run_script("--check", "--root", str(tmp_path)) == 0
    (tmp_path / "tsp" / "fake.py").write_text("", encoding="utf-8")
    assert run_script("--check", "--root", str(tmp_path)) == 1


def test_manifest_content() -> None:
    files = json.loads((ROOT / "web" / "js" / "engine" / "py-files.json").read_text("utf-8"))
    assert files == sorted(files)
    assert "tsp/core.py" in files
    assert "tsp/algorithms/held_karp.py" in files
    assert all(name.startswith("tsp/") and name.endswith(".py") for name in files)
