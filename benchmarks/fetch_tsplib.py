"""Preuzima TSPLIB instance sa zvaničnog sajta u `benchmarks/tsplib/`.

    python -m benchmarks.fetch_tsplib

Fajlovi se ne čuvaju u repozitorijumu jer TSPLIB ne navodi uslove dijeljenja;
vidi `benchmarks/tsplib/SOURCES.md`.
"""

import gzip
import sys
import urllib.error
import urllib.request
from pathlib import Path

from tsp import tsplib

BASE_URL = "https://comopt.ifi.uni-heidelberg.de/software/TSPLIB95/tsp/"
TARGET = Path(__file__).parent / "tsplib"

# Objavljeni optimumi (TSP-BEST.html na zvaničnom sajtu).
OPTIMA: dict[str, int] = {
    "eil51": 426,
    "berlin52": 7542,
    "kroA100": 21282,
    "ch150": 6528,
    "kroA200": 29368,
}
# Za kroA200 zvanični sajt ne objavljuje optimalnu rutu.
WITH_OPT_TOUR: tuple[str, ...] = ("eil51", "berlin52", "kroA100", "ch150")


def instance_path(name: str) -> Path:
    """Putanja preuzete instance."""
    return TARGET / f"{name}.tsp"


def tour_path(name: str) -> Path:
    """Putanja preuzete optimalne rute."""
    return TARGET / f"{name}.opt.tour"


def available() -> list[str]:
    """Imena instanci koje su već preuzete, redom iz OPTIMA."""
    return [name for name in OPTIMA if instance_path(name).exists()]


def download(file_name: str) -> bytes:
    """Preuzima i raspakuje jedan .gz fajl sa zvaničnog sajta."""
    request = urllib.request.Request(BASE_URL + file_name + ".gz", headers={"User-Agent": "curl"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return gzip.decompress(response.read())


def fetch(force: bool = False) -> int:
    """Preuzima fajlove koji nedostaju; vraća broj neuspjelih."""
    TARGET.mkdir(parents=True, exist_ok=True)
    targets = [instance_path(name) for name in OPTIMA]
    targets += [tour_path(name) for name in WITH_OPT_TOUR]
    failed = 0
    for target in targets:
        if target.exists() and not force:
            print(f"postoji   {target.name}")
            continue
        try:
            target.write_bytes(download(target.name))
        except (urllib.error.URLError, OSError) as error:
            print(f"GREŠKA    {target.name}: {error}", file=sys.stderr)
            failed += 1
            continue
        print(f"preuzeto  {target.name}")
    for name in available():
        tsplib.load(instance_path(name))  # provjera da je fajl čitljiv i tipa EUC_2D
    return failed


if __name__ == "__main__":
    sys.exit(1 if fetch(force="--force" in sys.argv[1:]) else 0)
