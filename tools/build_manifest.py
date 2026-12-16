"""Pravi spisak Python fajlova paketa `tsp/` koje stranica učitava u Pyodide.

python tools/build_manifest.py           upisuje web/js/engine/py-files.json
python tools/build_manifest.py --check   vraća 1 ako spisak nije ažuran
"""

import argparse
import json
import sys
from pathlib import Path

MANIFEST = Path("web") / "js" / "engine" / "py-files.json"


def list_files(root: Path) -> list[str]:
    """Sortirane putanje svih .py fajlova u tsp/, u odnosu na korijen repozitorijuma."""
    return sorted(path.relative_to(root).as_posix() for path in (root / "tsp").rglob("*.py"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="samo provjeri, ne upisuj")
    parser.add_argument(
        "--root", type=Path, default=Path(__file__).resolve().parent.parent, help="korijen repoa"
    )
    args = parser.parse_args()
    target = args.root / MANIFEST
    content = json.dumps(list_files(args.root), indent=2) + "\n"
    if args.check:
        if target.exists() and target.read_text(encoding="utf-8") == content:
            return 0
        print(f"{MANIFEST} nije ažuran; pokreni python tools/build_manifest.py", file=sys.stderr)
        return 1
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
