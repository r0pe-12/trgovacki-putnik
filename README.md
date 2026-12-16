# Trgovački putnik

Devet algoritama za problem trgovačkog putnika, napisanih u čistom Pythonu, sa testovima i mjerenjima. Isti kod kasnije pokreće i interaktivnu stranicu koja prikazuje rad algoritama korak po korak.

## Python paket

### Struktura

```
tsp/
  core.py           Instance, Tour, metrike, kanonski oblik rute
  algorithms/       po jedan modul po algoritmu: solve()
  trace/            po jedan modul po algoritmu: steps() za animaciju
  registry.py       spisak algoritama za testove, komandnu liniju i mjerenja
  tsplib.py         čitanje TSPLIB instanci tipa EUC_2D
  examples.py       školski primjer sa 5 gradova
  __main__.py       ulaz iz komandne linije
pseudocode/         pseudokod svakog algoritma, sa oznakama linija
tests/              pytest testovi
benchmarks/         mjerenja, podešavanje parametara, slike
tools/              skripta koja pravi spisak Python fajlova za stranicu
```

Paket `tsp/` koristi samo standardnu biblioteku i radi na Pythonu 3.12 ili novijem. Razvojne zavisnosti (`pytest`, `ruff`, `matplotlib`) postavlja `uv sync`.

### Pokretanje

```
python -m tsp --algo held_karp --n 12 --seed 1
python -m tsp --algo ant_colony --n 30 --param ants=10 --param rho=0.3
python -m tsp --algo held_karp --example --trace
```

Program ispisuje rutu, dužinu i vrijeme.

| Argument | Značenje |
|---|---|
| `--algo IME` | algoritam (obavezan); imena su u tabeli ispod |
| `--n N`, `--seed S` | nasumična instanca sa N gradova u jediničnom kvadratu |
| `--file PUTANJA` | TSPLIB fajl tipa `EUC_2D` |
| `--example` | školski primjer sa 5 gradova |
| `--metric` | `euclid` (podrazumijevano), `haversine` ili `euc2d`; ne važi uz `--file` |
| `--param ime=vrijednost` | parametar algoritma; može se ponoviti |
| `--trace` | ispisuje svaki korak algoritma kao red teksta, sa oznakom linije pseudokoda |
| `--force` | dozvoljava tačan algoritam iznad granice |

Tačni algoritmi odbijaju prevelike instance: gruba sila iznad 12 gradova, Held-Karp iznad 22, grananje i ograničavanje iznad 30. Greška korisnika daje poruku i izlazni kod 2.

### Testovi

```
uv run pytest             # brzi testovi
uv run pytest -m slow     # i spori
uv run ruff check . && uv run ruff format --check .
```

### Mjerenja

```
uv run python -m benchmarks.fetch_tsplib   # preuzima TSPLIB instance
uv run python -m benchmarks.tune           # podešavanje parametara metaheuristika
uv run python -m benchmarks.run            # puno mjerenje
uv run python -m benchmarks.run --quick    # kratka provjera
uv run python -m benchmarks.figures        # slike iz rezultata
```

Rezultati idu u `web/data/benchmarks.json` i `benchmarks/results.csv`, a slike u `benchmarks/figures/`.

## Algoritmi

| Modul | Grupa | Struktura podataka | Vremenska složenost |
|---|---|---|---|
| `brute_force` | tačni | matrica udaljenosti, generator permutacija | O(n!): (n−1)!/2 ruta, svaka O(n) |
| `held_karp` | tačni | bitmaska kao skup; tabela kao ravan niz (`array`) indeksiran sa `maska·n + grad`, plus niz prethodnika | O(n²·2ⁿ), memorija O(n·2ⁿ) |
| `branch_and_bound` | tačni | stek rekurzije, niz posjećenih, unaprijed izračunata najjeftinija grana svakog grada | najgori slučaj O(n!) |
| `mst_approx` | aproksimacioni | nizovi ključeva i roditelja (Prim bez hrpe), lista susjedstva stabla | O(n²) |
| `nearest_neighbor` | konstruktivni | niz posjećenih | O(n²) |
| `cheapest_insertion` | konstruktivni | ruta kao lista; za svaki grad van rute čuva se najbolje mjesto | najgori slučaj O(n³) |
| `two_opt` | lokalna pretraga | ruta kao lista; promjena dužine u O(1), obrtanje dijela rute u O(n) | O(n²) po prolazu; broj zamjena nije polinomski ograničen |
| `simulated_annealing` | metaheuristike | ruta kao lista | O(broj poteza · n) |
| `ant_colony` | metaheuristike | matrica feromona | O(iteracije · mravi · n²) |

Pravila koja važe za sve: izjednačenja se razrješavaju manjim indeksom grada; poboljšanje se prihvata samo ako skraćuje rutu za više od 1e-9; sve funkcije vraćaju rutu u kanonskom obliku (počinje gradom 0, drugi grad ima manji indeks od posljednjeg); metaheuristike vraćaju najbolju nađenu rutu. MST garancija (najviše dvostruka dužina optimalne rute) važi za metrike `euclid` i `haversine`.

## Zašto `algorithms/` i `trace/`

Svaki algoritam ima dva ulaza. `tsp/algorithms/<ime>.py` izlaže `solve(instance, **params)`: čistu i brzu implementaciju, koju mjere benchmarkovi i po kojoj se čita složenost. `tsp/trace/<ime>.py` izlaže `steps(instance, detail, **params)`: istu logiku kao generator koraka za animaciju i za `--trace`.

Razdvojeni su da se mjeri verzija bez troška generatora i bilježenja koraka. Da se ne raziđu, test za svaki algoritam provjerava da posljednji korak iz `steps()` nosi istu rutu koju vraća `solve()` za isti ulaz i isto sjeme.

## Šta broji `work`

Svaki korak nosi `work`: broj osnovnih operacija do tog trenutka. Osnovna operacija je čitanje udaljenosti, feromona ili unaprijed izračunate težine grane, pomjeranje jednog elementa pri obrtanju dijela rute, ili jedan prelaz u dinamičkom programiranju. `solve()` ne broji ništa.

| Algoritam | Šta ulazi u `work` |
|---|---|
| `brute_force` | n čitanja udaljenosti po provjerenoj ruti |
| `held_karp` | jedan prelaz dinamičkog programiranja (uključujući početna stanja i zatvaranje rute) i jedno čitanje prethodnika pri rekonstrukciji |
| `branch_and_bound` | čitanja za rutu najbližeg susjeda i njenu dužinu, n(n−1) za najjeftinije grane i isto toliko za redosljed susjeda; zatim dva čitanja po razmatranom djetetu i jedno pri zatvaranju potpune rute |
| `mst_approx` | n−1 čitanja za početne ključeve, jedno za svaki grad van stabla pri osvježavanju ključeva, n za dužinu rute |
| `nearest_neighbor` | jedno čitanje udaljenosti za svakog kandidata |
| `cheapest_insertion` | n−1 čitanja za grad najbliži gradu 0 i jedno za početnu rutu; zatim tri čitanja po izračunatom povećanju |
| `two_opt` | čitanja za početnu rutu i njenu dužinu, četiri čitanja po provjerenom paru grana, jedna operacija po elementu pomjerenom pri obrtanju |
| `simulated_annealing` | n čitanja za dužinu početne rute, četiri čitanja po potezu, jedna operacija po elementu pomjerenom pri obrtanju |
| `ant_colony` | čitanja za rutu najbližeg susjeda i n(n−1)/2 za matricu blizine; po iteraciji n(n−1)/2 čitanja feromona, zatim po mravu n(n−1)/2 čitanja težina i n čitanja za dužinu rute |

## Parametri

Vrijednosti su zadate u odnosu na instancu, pa znače isto na platnu i na mapi. „Prosječna dužina grane” je prosjek udaljenosti svih parova gradova.

| Algoritam | Parametar | Podrazumijevano | Značenje | Izvor |
|---|---|---|---|---|
| `nearest_neighbor` | `start` | 0 | početni grad | |
| `two_opt` | `initial` | ruta najbližeg susjeda iz grada 0 | početna ruta | |
| `simulated_annealing` | `seed` | 0 | sjeme generatora slučajnih brojeva | |
| | `t0_factor` | 1.0 | početna temperatura = faktor × prosječna dužina grane | izabrano |
| | `cooling` | 0.98 | množilac temperature poslije svakog nivoa | podešavanje (`benchmarks/tune.py`) |
| | `moves_per_temp` | 20·n | broj poteza po nivou temperature | podešavanje (`benchmarks/tune.py`) |
| | `t_end_factor` | 0.001 | kraj kad temperatura padne ispod faktor × prosječna dužina grane | izabrano |
| `ant_colony` | `seed` | 0 | sjeme generatora slučajnih brojeva | |
| | `ants` | min(n, 20) | broj mrava po iteraciji | Dorigo i Stützle preporučuju n; ograničeno na 20 zbog brzine u browseru |
| | `iterations` | 100 | broj iteracija | izabrano |
| | `rho` | 0.3 | udio feromona koji isparava po iteraciji | podešavanje (Dorigo i Stützle preporučuju 0,5) |
| | `pheromone_weight` | 1.0 | uticaj feromona na izbor grane | Dorigo i Stützle |
| | `distance_weight` | 5.0 | uticaj blizine na izbor grane | podešavanje, unutar opsega 2 do 5 koji preporučuju Dorigo i Stützle |
| | početni feromon | broj mrava / L | L je dužina rute najbližeg susjeda | Dorigo i Stützle |
| | nanošenje | 1 / dužina rute | svaki mrav nanosi na grane svoje rute | Dorigo i Stützle |

Izvor za koloniju mrava: M. Dorigo, T. Stützle, *Ant Colony Optimization*, MIT Press, 2004, poglavlje 3 (Ant System). Za simulirano kaljenje ne postoje opšte preporučene vrijednosti.

Podešavanje (`benchmarks/tune.py`, rezultati u `benchmarks/tune_results.csv`) radi na nasumičnim instancama sa 30 i 60 gradova čija se sjemena ne koriste u mjerenjima. Bira se kombinacija sa najkraćom prosječnom rutom među onima koje su najviše dvostruko sporije od polazne. Za kaljenje je ostala polazna kombinacija (`cooling` 0.98, `moves_per_temp` 20·n). Za koloniju mrava izabrano je `distance_weight` 5 i `rho` 0.3 umjesto polaznih 3 i 0.5; razlika u prosječnoj dužini je oko 0,07 %, dakle u granicama šuma.

Težina grane u koloniji mrava ograničena je odozgo na konačnu vrijednost, pa veliki `distance_weight` uz gradove na istoj poziciji ne izaziva prekoračenje.

## Korišćenje AI alata

> NACRT: tekst odobrava autor prije objavljivanja.
>
> U izradi ovog projekta korišćen je AI alat Claude Code (Anthropic). Alat je korišćen za razradu plana rada, pisanje i pregled koda, testova i dokumentacije. Izbor teme, obim algoritama, metodologiju mjerenja i konačan sadržaj odredio je i provjerio autor, koji odgovara za tačnost rada i može da objasni svaki njegov dio.

## Stranica

Interaktivna stranica (`web/`) dolazi kasnije.
