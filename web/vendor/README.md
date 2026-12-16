# Tuđi kod

Fajlovi u ovom folderu nisu mijenjani i stoje uz svoj fajl licence.

## Pyodide

| | |
|---|---|
| Ime | Pyodide (Python preveden u WebAssembly) |
| Verzija | 314.0.8 (Python 3.14.2) |
| Licenca | MPL-2.0, `pyodide/LICENSE` |
| Izvor | <https://github.com/pyodide/pyodide/releases/tag/314.0.8>, arhiva `pyodide-core-314.0.8.tar.bz2`; `LICENSE` iz repozitorija, oznaka `314.0.8` |
| Preuzeto | 16. 12. 2026. |

| Fajl | Veličina (B) | sha256 |
|---|---:|---|
| `pyodide/pyodide.mjs` | 17 758 | `1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70` |
| `pyodide/pyodide.asm.mjs` | 1 250 259 | `22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972` |
| `pyodide/pyodide.asm.wasm` | 9 597 892 | `e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329` |
| `pyodide/python_stdlib.zip` | 2 545 550 | `2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28` |
| `pyodide/pyodide-lock.json` | 119 077 | `5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010` |
| `pyodide/LICENSE` | 16 725 | `1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5` |

## GSAP

| | |
|---|---|
| Ime | GSAP, samo jezgro |
| Verzija | 3.15.1 |
| Licenca | Standard ‘No Charge’ GSAP License (<https://gsap.com/community/standard-license/>); vlasništvo Webflow-a, ne potpada pod licencu ovog repozitorija. Pojedinosti: `gsap/README.md` |
| Izvor | npm paket `gsap`, `dist/gsap.min.js` |
| Preuzeto | 16. 12. 2026. |

| Fajl | Veličina (B) | sha256 |
|---|---:|---|
| `gsap/gsap.min.js` | 73 357 | `3d1bea374ab1b703cc5c4105358eec63c4465efdc573931dc116e34a0a190c1b` |

## Lucide (ikone)

| | |
|---|---|
| Ime | Lucide |
| Verzija | 1.93.0 (komit `4efd784`) |
| Licenca | ISC („Copyright (c) 2026 Lucide Icons and Contributors”); ikone naslijeđene iz projekta Feather (među našima `arrow-down`, `arrow-up-right`, `check`, `chevron-down`, `moon`, `trash-2`) su pod MIT. Cio tekst: `../assets/LICENSE-Lucide.txt` |
| Izvor | <https://github.com/lucide-icons/lucide>, fascikla `icons/` |
| Preuzeto | 16. 12. 2026. |

Jedanaest ikona je prepisano bez izmjene putanja u `web/assets/icons.svg`, svaka kao `<symbol id="i-<ime>">`: `play`, `pause`, `step-forward`, `rotate-ccw`, `trash-2`, `chevron-down`, `moon`, `sun`, `arrow-down`, `arrow-up-right`, `check`. U izdanju 1.93.0 `trash-2` je zastarjelo drugo ime ikone `trash`, pa je `i-trash-2` crtež iz `icons/trash.svg`.

## Tuđe van ovog foldera

| Šta | Gdje je opisano |
|---|---|
| Fontovi Fraunces, IBM Plex Sans, IBM Plex Mono (SIL OFL 1.1) | `../fonts/README.md`, uz fajlove `LICENSE-*.txt` |
| Obris Crne Gore (Natural Earth, javno vlasništvo) i koordinate gradova (© OpenStreetMap contributors, ODbL 1.0) | `../data/SOURCES.md` |
| TSPLIB instance za mjerenja (ne čuvaju se u repozitoriju) | `../data/SOURCES.md` |

## Provjera

Kontrolni zbirovi iz tabela su ponovo provjereni 16. 12. 2026. (`shasum -a 256`), u završnoj provjeri stranice: svi fajlovi se poklapaju.
