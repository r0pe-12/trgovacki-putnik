"""Pravi fajlove koje stranica čita o paketu `tsp/`: spisak Python fajlova i registar.

python tools/build_manifest.py           upisuje web/js/engine/py-files.json i web/data/registry.json
python tools/build_manifest.py --check   vraća 1 ako neki od ta dva fajla nije ažuran
"""

import argparse
import importlib
import inspect
import json
import sys
from pathlib import Path
from typing import Any

MANIFEST = Path("web") / "js" / "engine" / "py-files.json"
REGISTRY = Path("web") / "data" / "registry.json"


def list_files(root: Path) -> list[str]:
    """Sortirane putanje svih .py fajlova u tsp/, u odnosu na korijen repozitorijuma."""
    return sorted(path.relative_to(root).as_posix() for path in (root / "tsp").rglob("*.py"))


def build_registry(root: Path) -> dict[str, Any]:
    """Algoritmi, podrazumijevani parametri i školski primjer, iz paketa u `root`."""
    sys.path.insert(0, str(root))
    try:
        registry = importlib.import_module("tsp.registry")
        examples = importlib.import_module("tsp.examples")
    finally:
        sys.path.remove(str(root))
    algorithms = []
    defaults: dict[str, dict[str, Any]] = {}
    for info in registry.ALGORITHMS.values():
        algorithms.append(
            {
                "name": info.name,
                "title": info.title,
                "group": info.group,
                "exact": info.exact,
                "randomized": info.randomized,
            }
        )
        # Prvi argument je instanca; ostali su parametri algoritma sa podrazumijevanom vrijednošću.
        parameters = list(inspect.signature(info.solve).parameters.values())[1:]
        defaults[info.name] = {parameter.name: parameter.default for parameter in parameters}
    school = examples.SCHOOL
    optimal = registry.ALGORITHMS["held_karp"].solve(school)
    return {
        "algorithms": algorithms,
        "defaults": defaults,
        "school": {
            "points": [list(point) for point in school.points],
            "names": list(examples.SCHOOL_NAMES),
            "optimal": {"order": list(optimal.order), "length": optimal.length},
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="samo provjeri, ne upisuj")
    parser.add_argument(
        "--root", type=Path, default=Path(__file__).resolve().parent.parent, help="korijen repoa"
    )
    args = parser.parse_args()
    outputs = {
        MANIFEST: json.dumps(list_files(args.root), indent=2) + "\n",
        REGISTRY: json.dumps(build_registry(args.root), indent=2, ensure_ascii=False) + "\n",
    }
    stale = False
    for relative, content in outputs.items():
        target = args.root / relative
        if args.check:
            if not target.exists() or target.read_text(encoding="utf-8") != content:
                print(
                    f"{relative} nije ažuran; pokreni python tools/build_manifest.py",
                    file=sys.stderr,
                )
                stale = True
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
    return 1 if stale else 0


if __name__ == "__main__":
    sys.exit(main())
