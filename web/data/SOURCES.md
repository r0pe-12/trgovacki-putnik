# Izvori podataka u `web/data/`

Komande se pokreću u korijenu repozitorija.

## `montenegro.json`: obris Crne Gore

- Izvor: Natural Earth, Admin 0 – Countries, razmjera 1:10m
- Adresa: <https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson> (stranica skupa: <https://www.naturalearthdata.com/downloads/10m-cultural-vectors/>)
- Licenca: javno vlasništvo (public domain)
- Preuzeto: 2026-12-16
- Komanda: `uv run python tools/build_map_data.py --outline <putanja do preuzetog fajla>`

Preuzeti fajl (oko 13 MB) ne ulazi u repozitorij. Skripta uzima jedini objekat sa `ADM0_A3 == "MNE"`, zadržava spoljne prstenove i zaokružuje koordinate na 4 decimale.

## `cities.json`: koordinate 20 gradova

- Izvor: OpenStreetMap, preko servisa Nominatim
- Adresa: `https://nominatim.openstreetmap.org/search?city=<ime>&country=Montenegro&format=jsonv2&limit=1`
- Licenca: ODbL 1.0; navodi se „© OpenStreetMap contributors” (<https://www.openstreetmap.org/copyright>)
- Preuzeto: 2026-12-16
- Komanda: `uv run python tools/build_map_data.py --cities`

Koordinate su zaokružene na 4 decimale. Imena su pisana našim pravopisom; uz svaki grad stoje `osm_type` i `osm_id` objekta iz kojeg je koordinata uzeta.

## TSPLIB instance u `benchmarks.json`

- Izvor: TSPLIB 95 (G. Reinelt), instance `eil51`, `berlin52`, `kroA100`, `ch150` i `kroA200`, sa objavljenim optimumima
- Adresa: <https://comopt.ifi.uni-heidelberg.de/software/TSPLIB95/tsp/>
- Komanda: `uv run python -m benchmarks.fetch_tsplib`

Sajt ne navodi uslove dijeljenja, pa se fajlovi instanci ne čuvaju u repozitoriju (`benchmarks/tsplib/*.tsp` i `*.tour` su u `.gitignore`). U `benchmarks.json` su samo naši rezultati na tim instancama: odstupanje od objavljenog optimuma i vrijeme.

## Fajlovi koje pravi ovaj repozitorij

| Fajl | Šta sadrži | Komanda |
|---|---|---|
| `registry.json` | spisak algoritama, podrazumijevani parametri, školski primjer | `uv run python tools/build_manifest.py` |
| `benchmarks.json` | mjerenja vremena i kvaliteta rješenja | `uv run python -m benchmarks.run` |
| `intro-steps.json` | snimljeni koraci za animaciju uvoda | `uv run python tools/record_intro.py` |
| `primjene.json` | tekstovi „Svrha i primjena” sa izvorima | pisan ručno; provjerava ga `uv run pytest tests/test_web_data.py` |
