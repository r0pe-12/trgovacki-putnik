# Mjerenja u browseru

Ovdje su vremena paketa `tsp` kad radi u browseru (Pyodide u pozadinskoj niti) i granice broja gradova koje su po njima zaključane u `web/js/limits.js`.

| | |
|---|---|
| Računar | Apple M5 Pro, macOS 27.3 |
| Browser | Google Chrome 159.0.8154.60, običan tab, bez DevTools-a |
| Pyodide | 314.0.8 (Python 3.14.2) |
| Datum | 16. 12. 2026. |
| Sirovi rezultati | `results.jsonl` (dva pokretanja, oznake `run1` i `run2`) |

## Kako se ponavlja

```
caffeinate -i python3 tools/bench_server.py
open -a "Google Chrome" "http://localhost:8765/web/dev/bench.html?auto=1"
```

Stranica sama pokrene sve stavke i svaku pošalje serveru, koji je dopiše kao red u `results.jsonl`; posljednji red je `finished`. Jedno pokretanje traje oko minut. Mjeri se u običnom tabu jer je tab pod alatom za automatizaciju oko 4 puta sporiji. Tačke su `random_instance(n, sjeme)`, iste kao u mjerenjima iz komandne linije.

## Učitavanje

Od početka navigacije do spremnog Pythona: 703 i 715 ms (`loadPyodide` oko 622 ms, dohvat 28 Python fajlova 12 ms, uvoz 25 ms). Server je lokalni, pa u ovome nema prenosa preko mreže. Ranija provjera (`docs/pyodide-provjera/NALAZI.md`) dala je 692 ms toplo i 828 ms hladno.

## `solve()` na granici

Ponavljanje dok zbir ne pređe 1 s, prosjek po pokretanju, tri serije po pokretanju stranice. „Ovdje” je medijana svih šest serija. Za grananje i ograničavanje 20 rasporeda (sjemena 1 do 20), po jedno rješavanje: medijana i najgori.

| Algoritam | n | Ovdje (s) | Najsporija serija (s) | NALAZI.md (s) | × 3 (s) |
|---|---:|---:|---:|---:|---:|
| Gruba sila | 11 | 0,72 | 1,22 | 0,73 | 3,7 |
| Grananje i ograničavanje | 14 | 0,097 (medijana), 1,89 (najgori) | 1,89 | 0,105 i 1,88 | 5,7 |
| Held-Karp | 19 | 2,15 | 3,22 | 2,22 | 9,6 |
| Kolonija mrava | 60 | 0,30 | 0,31 | 0,31 | 0,9 |
| Simulirano kaljenje | 200 | 0,68 | 0,68 | 0,67 | 2,0 |
| 2-opt | 200 | 0,011 | 0,011 | 0,010 | 0,03 |
| Najjeftinije umetanje | 200 | 0,014 | 0,014 | 0,013 | 0,04 |
| Najbliži susjed | 200 | 0,00075 | 0,00076 | 0,00078 | 0,002 |
| MST 2-aproksimacija | 200 | 0,00162 | 0,00164 | 0,00165 | 0,005 |

Kolona „× 3” množi najsporiju seriju. Held-Karp na 19 gradova je u prvom pokretanju dao 3,22, 3,10 i 2,04 s, a u drugom 2,14 do 2,15 s; i najsporija serija ostaje ispod 10 s sa rezervom, ali je to granica sa najmanje prostora. Nijedan od 20 rasporeda grananja i ograničavanja nije prekinut (prekid je na 20 s).

Iznad granice (samo za izvještaj): gruba sila na 12 gradova 8,68 i 8,33 s; Held-Karp na 20 gradova 4,52 i 4,72 s.

## Koraci

Na granici, uzorkovano (`"summary"`); vrijeme je ukupno, sa obje strane, uz brojanje koraka koje teče uporedo. Drugo pokretanje.

| Algoritam | n | Koraka | Prvi paket (ms) | Najsporiji paket (ms) | Svi paketi (ms) |
|---|---:|---:|---:|---:|---:|
| Gruba sila | 11 | 39 475 | 21 | 49 | 1 718 |
| Grananje i ograničavanje | 14 | 40 007 | 11 | 156 | 621 |
| Held-Karp | 19 | 40 027 | 36 | 52 | 3 424 |
| Kolonija mrava | 60 | 110 | 185 | 185 | 748 |
| Simulirano kaljenje | 200 | 39 105 | 31 | 25 | 1 710 |
| 2-opt | 200 | 38 719 | 14 | 11 | 202 |
| Najjeftinije umetanje | 200 | 19 900 | 14 | 10 | 177 |
| Najbliži susjed | 200 | 399 | 12 | 9 | 20 |
| MST 2-aproksimacija | 200 | 446 | 10 | 7 | 10 |

Svaki korak (`"full"`) na `fullUpTo`, drugo pokretanje:

| Algoritam | n | Koraka | Svi paketi (ms) |
|---|---:|---:|---:|
| Gruba sila | 7 | 371 | 2 |
| Grananje i ograničavanje | 9 | 9 155 | 44 |
| Held-Karp | 7 | 206 | 1 |
| Kolonija mrava | 60 | 110 | 748 |
| Simulirano kaljenje | 7 | 47 891 | 257 |
| 2-opt | 30 | 1 228 | 5 |
| Najjeftinije umetanje | 30 | 435 | 2 |
| Najbliži susjed | 200 | 399 | 20 |
| MST 2-aproksimacija | 200 | 446 | 10 |

Paket nije uvijek brži od jedne sličice (16,7 ms): kod uzorkovanih koraka generator između dva javljena koraka izvrši mnogo nejavljenih, a paket kolonije mrava nosi po nekoliko matrica feromona 60 × 60 (oko 250 000 znakova). Računanje je u pozadinskoj niti, pa stranica za to vrijeme ne staje; plejer čeka paket u stanju `waiting`.

## Zaključane granice

Pravila: (a) `solve()` na granici, pomnožen sa 3, najviše 10 s (za grananje i ograničavanje najgori od 20 rasporeda); (b) uzorkovani koraci na granici: najviše 50 000 i prvi paket za manje od 1 s; (c) svi koraci na `fullUpTo`: najviše 60 000.

| Algoritam | `max` | `fullUpTo` | (a) | (b) | (c) |
|---|---:|---:|---|---|---|
| Gruba sila | 11 | 7 | da | da | da |
| Grananje i ograničavanje | 14 | 9 | da | da | da |
| Held-Karp | 19 | 7 | da | da | da |
| Kolonija mrava | 60 | 60 | da | da | da |
| Simulirano kaljenje | 200 | 7 | da | da | da |
| 2-opt | 200 | 30 | da | da | da |
| Najjeftinije umetanje | 200 | 30 | da | da | da |
| Najbliži susjed | 200 | 200 | da | da | da |
| MST 2-aproksimacija | 200 | 200 | da | da | da |

Nijedna granica nije spuštena. U `limits.js` su upisana izmjerena vremena (`ref`).

## Šta nije izmjereno

- Firefox (nije instaliran na ovom računaru).
- Sporiji računari: rezerva od 3 puta je procjena, ne mjerenje.
- Učitavanje sa GitHub Pages. Procjena: prenosi se oko 6,3 MB (gzip), pa kriterijum „10 sekundi” traži vezu od oko 6 Mbit/s ili bržu. Stvarno mjerenje je na autorovoj listi za završnu provjeru.
