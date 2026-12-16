"""Snima zamjene 2-opta za uvod stranice u web/data/intro-steps.json.

Pokretanje:
    uv run python tools/record_intro.py          # upisuje fajl
    uv run python tools/record_intro.py --check  # 0 ako je fajl aktuelan, inače 1

Tačke su random.Random(seed) u [0, 1.6) × [0, 1), a početna ruta izmiješan redosljed istim
sjemenom. Sjeme je najmanji nenegativan cio broj za koji je početna ruta između 4,5 i 5,5 puta
duža od konačne, jer naslov kraja stranice kaže „pet puta kraća ruta”.
"""

import argparse
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from tsp.core import Instance, shuffled, tour_length  # noqa: E402
from tsp.trace import two_opt  # noqa: E402

OUT = ROOT / "web" / "data" / "intro-steps.json"
CITIES = 64
WIDTH = 1.6
RATIO_MIN = 4.5
RATIO_MAX = 5.5
MAX_SEED = 10_000


def record(seed: int) -> dict:
    """Tačke, početna ruta i svi koraci `swap` za dato sjeme."""
    rng = random.Random(seed)
    points = [[rng.random() * WIDTH, rng.random()] for _ in range(CITIES)]
    initial = shuffled(range(CITIES), random.Random(seed))
    instance = Instance.from_points([(x, y) for x, y in points])
    budget = 10**9  # ništa se ne uzorkuje: trebaju sve zamjene
    swaps = [
        {"edges": step["edges"], "order": step["order"], "length": step["length"]}
        for step in two_opt.steps(instance, "full", budget, budget, initial=initial)
        if step["type"] == "swap"
    ]
    return {
        "seed": seed,
        "points": points,
        "initial": initial,
        "initial_length": tour_length(instance, initial),
        "final_length": tour_length(instance, swaps[-1]["order"]) if swaps else 0.0,
        "swaps": swaps,
    }


def build() -> dict:
    for seed in range(MAX_SEED):
        data = record(seed)
        if data["swaps"] and RATIO_MIN <= data["initial_length"] / data["final_length"] < RATIO_MAX:
            return data
    raise SystemExit(f"nijedno sjeme ispod {MAX_SEED} ne daje traženi odnos dužina")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="samo provjeri da li je fajl aktuelan")
    args = parser.parse_args()
    text = json.dumps(build(), separators=(",", ":"), allow_nan=False) + "\n"
    if args.check:
        if OUT.exists() and OUT.read_text(encoding="utf-8") == text:
            return 0
        print(f"{OUT.relative_to(ROOT)} nije aktuelan; pokreni tools/record_intro.py")
        return 1
    OUT.write_text(text, encoding="utf-8")
    print(f"upisano: {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
