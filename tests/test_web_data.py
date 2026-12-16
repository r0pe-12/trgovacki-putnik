"""Provjere podataka stranice: sadržaj „Svrha i primjena” (web/data/primjene.json)."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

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
