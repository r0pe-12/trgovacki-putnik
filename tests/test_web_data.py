"""Provjere podataka stranice: sadržaj „Svrha i primjena” (web/data/primjene.json) i mapa."""

import json
import math
import re
import subprocess
import sys
from pathlib import Path

import pytest

from tsp.core import EARTH_RADIUS_KM, Instance
from tsp.registry import ALGORITHMS

ROOT = Path(__file__).resolve().parent.parent
PRIMJENE = ROOT / "web" / "data" / "primjene.json"

STRUCTURES = {
    "distance_matrix",
    "route_list",
    "bitmask_set",
    "dp_table",
    "recursion_stack",
    "visited_array",
    "tree_parent_array",
    "pheromone_matrix",
}
APPLICATIONS = {"delivery", "vehicle_routing", "pcb_drilling", "robot_paths", "job_sequencing"}
GFG = "geeksforgeeks.org/real-time-application-of-data-structures"


@pytest.fixture(scope="module")
def data() -> dict:
    return json.loads(PRIMJENE.read_text(encoding="utf-8"))


def source_lists(data: dict) -> list[tuple[str, list[str]]]:
    """Svi spiskovi izvora uz tvrdnje: (gdje, spisak)."""
    out = [(f"primjena {a['id']}", a["sources"]) for a in data["problem"]["applications"]]
    for s in data["structures"]:
        out += [
            (f"struktura {s['id']} [{i}]", p["sources"]) for i, p in enumerate(s["in_practice"])
        ]
    out += [(f"algoritam {name}", a["sources"]) for name, a in data["algorithms"].items()]
    return out


def test_primjene_cover_registry(data):
    assert set(data["algorithms"]) == set(ALGORITHMS)


def test_primjene_structures(data):
    ids = [s["id"] for s in data["structures"]]
    assert len(ids) == 8
    assert set(ids) == STRUCTURES
    used = set()
    for name, algo in data["algorithms"].items():
        assert algo["structures"], f"{name}: nema struktura"
        for sid in algo["structures"]:
            assert sid in STRUCTURES, f"{name}: nepoznata struktura {sid}"
        used.update(algo["structures"])
    assert used == STRUCTURES, f"strukture bez algoritma: {STRUCTURES - used}"
    for s in data["structures"]:
        assert s["in_practice"], f"{s['id']}: nema primjera iz prakse"


def test_primjene_applications(data):
    apps = data["problem"]["applications"]
    assert len(apps) == 5
    assert {a["id"] for a in apps} == APPLICATIONS
    assert [a["id"] for a in apps if a.get("map") is True] == ["delivery"]


def test_every_claim_has_source(data):
    sources = {s["id"]: s for s in data["sources"]}
    assert len(sources) == len(data["sources"]), "id izvora se ponavlja"
    used = set()
    for where, ids in source_lists(data):
        assert ids, f"{where}: nema izvora"
        for sid in ids:
            assert sid in sources, f"{where}: nepoznat izvor {sid}"
        used.update(ids)
    for sid, s in sources.items():
        assert s.get("title"), f"{sid}: nema naslova"
        assert s.get("accessed"), f"{sid}: nema datuma čitanja"
        assert s.get("url") or (s.get("authors") and s.get("year")), f"{sid}: nema adrese ni autora"
    gfg = [sid for sid, s in sources.items() if GFG in s.get("url", "")]
    assert gfg, "nema članka sa GeeksforGeeks"
    assert used & set(gfg), "članak sa GeeksforGeeks ne koristi nijedna stavka"
    assert used == set(sources), f"izvori koje niko ne koristi: {set(sources) - used}"


def test_text_limits(data):
    def check(where: str, text: str, limit: int | None = None):
        assert isinstance(text, str) and text.strip(), f"{where}: prazno"
        if limit is not None:
            assert len(text) <= limit, f"{where}: {len(text)} znakova, najviše {limit}"

    check("problem.purpose", data["problem"]["purpose"])
    for a in data["problem"]["applications"]:
        check(f"{a['id']}.name", a["name"])
        check(f"{a['id']}.text", a["text"], 200)
    for s in data["structures"]:
        check(f"{s['id']}.name", s["name"])
        check(f"{s['id']}.what", s["what"], 200)
        check(f"{s['id']}.why", s["why"], 200)
        for i, p in enumerate(s["in_practice"]):
            check(f"{s['id']}.in_practice[{i}]", p["text"])
    for name, a in data["algorithms"].items():
        check(f"{name}.purpose", a["purpose"], 220)
        check(f"{name}.use", a["use"], 220)


def test_readme_table_is_current():
    result = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "build_primjene.py"), "--check"],
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_fixtures_are_current():
    result = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "export_fixtures.py"), "--check"],
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


# ── Mapa: obris i gradovi ────────────────────────────────────────────────────

DATA = ROOT / "web" / "data"
CITY_NAMES = [
    "Podgorica",
    "Nikšić",
    "Pljevlja",
    "Bijelo Polje",
    "Cetinje",
    "Bar",
    "Herceg Novi",
    "Berane",
    "Budva",
    "Ulcinj",
    "Tivat",
    "Rožaje",
    "Kotor",
    "Danilovgrad",
    "Mojkovac",
    "Plav",
    "Kolašin",
    "Žabljak",
    "Plužine",
    "Andrijevica",
]


@pytest.fixture(scope="module")
def cities() -> list[dict]:
    return json.loads((DATA / "cities.json").read_text(encoding="utf-8"))["cities"]


@pytest.fixture(scope="module")
def outline() -> dict:
    return json.loads((DATA / "montenegro.json").read_text(encoding="utf-8"))


def test_cities(cities):
    assert [c["name"] for c in cities] == CITY_NAMES
    for c in cities:
        assert 41.8 <= c["lat"] <= 43.6, c["name"]
        assert 18.4 <= c["lon"] <= 20.4, c["name"]
        assert c["osm_id"], c["name"]
    podgorica, niksic = cities[0], cities[1]
    assert abs(podgorica["lat"] - 42.44) <= 0.05
    assert abs(podgorica["lon"] - 19.26) <= 0.05
    instance = Instance.from_points(
        [(podgorica["lat"], podgorica["lon"]), (niksic["lat"], niksic["lon"])], "haversine"
    )
    assert 44 <= instance.dist[0][1] <= 48


def test_outline(outline):
    rings = outline["rings"]
    assert len(rings) >= 1
    assert max(len(ring) for ring in rings) >= 200
    lon_min, lat_min, lon_max, lat_max = outline["bbox"]
    assert 18.3 <= lon_min < lon_max <= 20.5
    assert 41.7 <= lat_min < lat_max <= 43.7


def _inside(ring: list[list[float]], lon: float, lat: float) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1], strict=True):
        if (y1 > lat) != (y2 > lat) and lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def _km_to_ring(ring: list[list[float]], lon: float, lat: float) -> float:
    """Udaljenost do ivice prstena u ravni (stepeni u kilometre na širini tačke)."""
    kx = math.radians(EARTH_RADIUS_KM) * math.cos(math.radians(lat))
    ky = math.radians(EARTH_RADIUS_KM)
    best = math.inf
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1], strict=True):
        ax, ay = (x1 - lon) * kx, (y1 - lat) * ky
        bx, by = (x2 - lon) * kx, (y2 - lat) * ky
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = 0.0 if length == 0 else min(1.0, max(0.0, -(ax * dx + ay * dy) / length))
        best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def test_cities_inside_outline(cities, outline):
    ring = max(outline["rings"], key=len)
    for c in cities:
        near = _inside(ring, c["lon"], c["lat"]) or _km_to_ring(ring, c["lon"], c["lat"]) <= 3
        assert near, c["name"]


def test_sources_documented():
    text = (DATA / "SOURCES.md").read_text(encoding="utf-8")
    for word in ("Natural Earth", "OpenStreetMap", "ODbL"):
        assert word in text
    assert re.search(r"\b20\d\d-\d\d-\d\d\b", text)


def test_intro_steps():
    """Snimak uvoda je aktuelan, a njegovi brojevi se slažu sa paketom."""
    from tsp.algorithms import two_opt
    from tsp.core import tour_length

    result = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "record_intro.py"), "--check"],
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr

    data = json.loads((ROOT / "web" / "data" / "intro-steps.json").read_text(encoding="utf-8"))
    assert len(data["points"]) == 64
    assert all(0 <= x <= 1.6 and 0 <= y <= 1 for x, y in data["points"])
    assert sorted(data["initial"]) == list(range(64))

    instance = Instance.from_points([(x, y) for x, y in data["points"]])
    last = data["swaps"][-1]
    assert sorted(last["order"]) == list(range(64))
    assert tour_length(instance, data["initial"]) == pytest.approx(data["initial_length"])
    assert tour_length(instance, last["order"]) == pytest.approx(data["final_length"])
    assert last["length"] == pytest.approx(data["final_length"])
    solved = two_opt.solve(instance, initial=data["initial"])
    assert solved.length == pytest.approx(data["final_length"])
    assert 4.5 <= data["initial_length"] / data["final_length"] < 5.5


def test_readme_sources_have_no_double_period():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    block = readme.split("<!-- primjene:start -->")[1].split("<!-- primjene:end -->")[0]
    assert ".." not in block, "izvor se završava dvjema tačkama"
