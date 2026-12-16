"""Pravi podatke za sekciju Mapa: obris Crne Gore i koordinate gradova.

uv run python tools/build_map_data.py --outline <putanja do ne_10m_admin_0_countries.geojson>
    upisuje web/data/montenegro.json (Natural Earth, Admin 0 – Countries, 1:10m)
uv run python tools/build_map_data.py --cities
    upisuje web/data/cities.json (OpenStreetMap preko Nominatima, jedan zahtjev u sekundi)

Natural Earth fajl se preuzima ručno u privremeni folder van repozitorija; adresa je u
web/data/SOURCES.md. Skripta za gradove traži pristup internetu.
"""

import argparse
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUTLINE = ROOT / "web" / "data" / "montenegro.json"
CITIES = ROOT / "web" / "data" / "cities.json"

NE_SOURCE = "Natural Earth, Admin 0 – Countries"
NOMINATIM = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "tsp-studentski-projekat/1.0"
# Imena našim pravopisom; ovim redom idu u fajl.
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
# Okvir u kojem svaki grad mora biti: [lonMin, latMin, lonMax, latMax].
COUNTRY_BOX = (18.4, 41.8, 20.4, 43.6)


def write_json(path: Path, data: dict[str, Any]) -> None:
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    path.write_text(text + "\n", encoding="utf-8")


def build_outline(source: Path) -> dict[str, Any]:
    """Izdvaja obris Crne Gore: spoljni prstenovi, koordinate na 4 decimale."""
    collection = json.loads(source.read_text(encoding="utf-8"))
    found = [f for f in collection["features"] if f["properties"].get("ADM0_A3") == "MNE"]
    if len(found) != 1:
        raise ValueError(f"očekivan tačno jedan objekat sa ADM0_A3 == MNE, nađeno {len(found)}")
    feature = found[0]
    name = feature["properties"].get("NAME")
    if name != "Montenegro":
        raise ValueError(f"objekat MNE se zove {name!r}, a ne Montenegro")
    geometry = feature["geometry"]
    if geometry["type"] == "Polygon":
        polygons = [geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        polygons = geometry["coordinates"]
    else:
        raise ValueError(f"neočekivana geometrija: {geometry['type']}")
    rings = []
    for polygon in polygons:
        ring: list[list[float]] = []
        for lon, lat, *_ in polygon[0]:
            point = [round(lon, 4), round(lat, 4)]
            if not ring or ring[-1] != point:
                ring.append(point)
        rings.append(ring)
    rings.sort(key=len, reverse=True)
    lons = [p[0] for ring in rings for p in ring]
    lats = [p[1] for ring in rings for p in ring]
    return {
        "source": NE_SOURCE,
        "scale": "1:10m",
        "retrieved": date.today().isoformat(),
        "bbox": [min(lons), min(lats), max(lons), max(lats)],
        "rings": rings,
    }


def fetch_city(name: str) -> dict[str, Any]:
    query = urllib.parse.urlencode(
        {"city": name, "country": "Montenegro", "format": "jsonv2", "limit": 1}
    )
    request = urllib.request.Request(f"{NOMINATIM}?{query}", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        results = json.load(response)
    if not results:
        raise ValueError(f"Nominatim nije našao grad {name}")
    hit = results[0]
    lat, lon = round(float(hit["lat"]), 4), round(float(hit["lon"]), 4)
    lon_min, lat_min, lon_max, lat_max = COUNTRY_BOX
    if not (lat_min <= lat <= lat_max and lon_min <= lon <= lon_max):
        raise ValueError(f"{name}: koordinate ({lat}, {lon}) su van Crne Gore")
    return {
        "name": name,
        "lat": lat,
        "lon": lon,
        "osm_type": hit["osm_type"],
        "osm_id": hit["osm_id"],
    }


def build_cities() -> dict[str, Any]:
    cities = []
    for i, name in enumerate(CITY_NAMES):
        if i:
            time.sleep(1.1)  # pravilo Nominatima: najviše jedan zahtjev u sekundi
        cities.append(fetch_city(name))
        print(f"{name}: {cities[-1]['lat']}, {cities[-1]['lon']}", file=sys.stderr)
    return {
        "source": "OpenStreetMap",
        "license": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "retrieved": date.today().isoformat(),
        "cities": cities,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--outline", type=Path, metavar="PUTANJA", help="Natural Earth GeoJSON")
    parser.add_argument("--cities", action="store_true", help="preuzmi koordinate gradova")
    args = parser.parse_args()
    if not args.outline and not args.cities:
        parser.error("navedi --outline <putanja> ili --cities")
    if args.outline:
        write_json(OUTLINE, build_outline(args.outline))
    if args.cities:
        write_json(CITIES, build_cities())
    return 0


if __name__ == "__main__":
    sys.exit(main())
