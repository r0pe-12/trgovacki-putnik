"""Pravi uzorke koraka za JavaScript testove modula za crtanje.

python tools/export_fixtures.py           upisuje web/tests/fixtures/steps/<algo>.<slučaj>.json
python tools/export_fixtures.py --check   vraća 1 ako neki uzorak nije ažuran

Slučajevi: `school` (školski primjer, svi koraci), `r12` (dvanaest nasumičnih gradova,
uzorkovani koraci) i `n3` (tri grada, samo `done`). Gruba sila umjesto `r12` ima `r9`,
jer bi dvanaest gradova u Pythonu trajalo oko minut pri svakom pokretanju testova.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from tsp.algorithms.two_opt import initial_order
from tsp.core import Instance, random_instance
from tsp.examples import SCHOOL, SCHOOL_NAMES
from tsp.registry import ALGORITHMS

OUT = Path("web") / "tests" / "fixtures" / "steps"
PARAMS: dict[str, dict[str, Any]] = {
    "simulated_annealing": {"moves_per_temp": 5, "cooling": 0.8},
    "ant_colony": {"iterations": 5},
}
N3 = Instance.from_points([(0.2, 0.2), (1.2, 0.3), (0.6, 0.9)], "euclid")


def cases(algo: str) -> list[tuple[str, Instance, list[str], str]]:
    """(ime slučaja, instanca, oznake gradova, nivo detalja)."""
    n = 9 if algo == "brute_force" else 12
    random = random_instance(n, 3)
    return [
        ("school", SCHOOL, list(SCHOOL_NAMES), "full"),
        (f"r{n}", random, [str(i) for i in range(n)], "summary"),
        ("n3", N3, ["0", "1", "2"], "full"),
    ]


def build() -> dict[Path, str]:
    """Sadržaj svih uzoraka po putanji (u odnosu na korijen repozitorija)."""
    out: dict[Path, str] = {}
    for algo, info in ALGORITHMS.items():
        params = PARAMS.get(algo, {})
        for case, instance, labels, detail in cases(algo):
            steps = list(info.steps(instance, detail, 60, 40, **params))
            data: dict[str, Any] = {
                "algo": algo,
                "points": [list(point) for point in instance.points],
                "labels": labels,
                "metric": instance.metric,
                "detail": detail,
                "params": params,
            }
            if algo == "two_opt":
                data["initialOrder"] = initial_order(instance, None) if instance.n else []
            data["steps"] = steps
            text = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
            out[OUT / f"{algo}.{case}.json"] = text + "\n"
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="samo provjeri, ne upisuj")
    args = parser.parse_args()
    stale = False
    for relative, content in build().items():
        target = ROOT / relative
        if args.check:
            if not target.exists() or target.read_text(encoding="utf-8") != content:
                print(
                    f"{relative} nije ažuran; pokreni python tools/export_fixtures.py",
                    file=sys.stderr,
                )
                stale = True
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
    return 1 if stale else 0


if __name__ == "__main__":
    sys.exit(main())
