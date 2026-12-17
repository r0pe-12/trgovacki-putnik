# Trgovački putnik

Devet algoritama za problem trgovačkog putnika, napisanih u čistom Pythonu, sa testovima i mjerenjima. Isti kod pokreće i interaktivnu stranicu (`web/`) koja prikazuje rad algoritama korak po korak; opisana je u odjeljku „Stranica” na kraju.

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
tools/              skripte koje prave podatke za stranicu i lokalni server za mjerenja
web/                interaktivna stranica (odjeljak „Stranica”)
```

Paket `tsp/` koristi samo standardnu biblioteku i radi na Pythonu 3.12 ili novijem. Razvojne zavisnosti (`pytest`, `ruff`, `matplotlib`) postavlja `uv sync`.

### Pokretanje

```
python -m tsp --algo held_karp --n 12 --seed 1
python -m tsp --algo ant_colony --n 30 --param ants=10 --param rho=0.5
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
uv run python -m benchmarks.run --only ant_colony   # ponavlja mjerenje jedne heuristike
uv run python -m benchmarks.figures        # slike iz rezultata
```

Rezultati idu u `web/data/benchmarks.json` i `benchmarks/results.csv`, a slike u `benchmarks/figures/`. `--only IME` mjeri samo navedenu heuristiku i njene redove upisuje u postojeće rezultate, na istom računaru; koristi se kad se promijeni parametar jednog algoritma, da se ne ponavlja cijelo mjerenje. Uz vrijeme se bilježi i prosječan broj osnovnih operacija (`work`) po veličini; on ne zavisi od računara i ide samo u CSV.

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

### Svrha i primjena

Čemu koji algoritam služi, gdje se koristi i koja struktura podataka nosi rješenje. Isti sadržaj stranica prikazuje u laboratoriji; izvor je `web/data/primjene.json`, a tabelu pravi `tools/build_primjene.py`. Brojevi u uglastim zagradama upućuju na spisak izvora ispod tabele.

<!-- primjene:start -->
<!-- Pravi tools/build_primjene.py iz web/data/primjene.json; ne mijenjati ručno. -->

| Algoritam | Struktura podataka | Svrha | Primjena |
|---|---|---|---|
| Gruba sila | matrica udaljenosti | Provjerava sve rute, pa sigurno nalazi najkraću. Broj ruta raste kao (n−1)!, zato je upotrebljiva samo za sasvim male primjere. | Direktan postupak sa kojim se porede bolji: Held-Karp je dokazano brži od pregleda svih ruta. [3] |
| Held-Karp | bitmaska kao skup, tabela dinamičkog programiranja, matrica udaljenosti | Nalazi najkraću rutu dinamičkim programiranjem po podskupovima gradova, u najviše oko n²·2ⁿ koraka, što je mnogo manje od pregleda svih ruta. | Tačno rješenje malih instanci. Njegova granica je i dalje najbolja poznata garancija vremena za opšti postupak, ali 100 gradova ostaje daleko van domašaja. [3] |
| Grananje i ograničavanje | stek rekurzije, niz posjećenih, matrica udaljenosti | Uređen iscrpan pregled: skup ruta se dijeli na dijelove, a dio se odbacuje čim njegova donja granica nije bolja od rute koja je već nađena. | Metoda je nastala na trgovačkom putniku i navodi se među tačnim pristupima; srodna pretraga sa vraćanjem rješava Hamiltonov put, sudoku i problem n dama. [1][2][3] |
| MST 2-aproksimacija | stablo kao niz roditelja, matrica udaljenosti | Gradi minimalno razapinjuće stablo i obilazi ga preskačući već posjećene gradove. Uz nejednakost trougla ruta je najviše dva puta duža od najkraće. | Kad treba dokazana granica kvaliteta. U praksi ga najbliži susjed i slični postupci nadmašuju, pa služi kao mjerilo i kao primjer algoritma sa garancijom. [4] |
| Najbliži susjed | niz posjećenih, matrica udaljenosti | Iz trenutnog grada uvijek ide u najbliži neposjećeni. Najprostija i vrlo brza heuristika, složenosti O(n²). | Brzo početno rješenje za lokalnu pretragu. Na nasumičnim instancama ruta je u prosjeku oko 25 % iznad Held-Karpove donje granice. [2][4] |
| Najjeftinije umetanje | ruta kao lista, matrica udaljenosti | Kreće od male rute i redom ubacuje preostale gradove, svaki na mjesto gdje najmanje produžava rutu. | Konstruktivni postupak za brzo izvodljivo rješenje koje se zatim popravlja; metode trgovačkog putnika tako daju dobra rješenja i u rutiranju vozila. [2] |
| 2-opt | ruta kao lista, matrica udaljenosti | Popravlja gotovu rutu: uklanja dvije grane i spaja dijelove drugačije kad je to kraće, sve dok nijedna takva zamjena više ne pomaže. | Uobičajen korak popravke poslije konstruktivne heuristike i potez na kojem rade tabu pretraga i simulirano kaljenje; na nasumičnim instancama oko 5 % iznad Held-Karpove granice. [2][4] |
| Simulirano kaljenje | ruta kao lista, matrica udaljenosti | Nasumična lokalna pretraga koja ponekad prihvati i lošiji potez, sve rjeđe kako „temperatura” pada, pa ne ostaje zarobljena u prvom lokalnom minimumu. | Uvedeno za fizičko projektovanje računara: podjelu kola na čipove, raspored komponenti i ožičavanje; na trgovačkom putniku je isprobano na više hiljada gradova. [5] |
| Kolonija mrava | matrica feromona, matrica udaljenosti | Mravi grade rute birajući grane prema tragu feromona i blizini gradova; trag isparava i pojačava se na granama kratkih ruta, pa kolonija postepeno nalazi bolje. | Autori su postupak primijenili i na asimetričnog trgovačkog putnika, kvadratni problem dodjele i raspoređivanje poslova po mašinama (job-shop). [6] |

Izvori:

1. GeeksforGeeks, „Real-life Applications of Data Structures and Algorithms (DSA)”, GeeksforGeeks, posljednja izmjena 3. 10. 2025. <https://www.geeksforgeeks.org/real-time-application-of-data-structures/> (pročitano 16. 12. 2026.)
2. R. Matai, S. P. Singh, M. L. Mittal, „Traveling Salesman Problem: an Overview of Applications, Formulations, and Solution Approaches”, u: D. Davendra (ur.), Traveling Salesman Problem, Theory and Applications, InTech, 2010, DOI 10.5772/12909. <https://www.intechopen.com/chapters/12736> (pročitano 16. 12. 2026.)
3. D. L. Applegate, R. E. Bixby, V. Chvátal, W. J. Cook, „The Traveling Salesman Problem: A Computational Study, poglavlje 1 „The Problem””, Princeton University Press, 2006; pročitano prvo poglavlje koje izdavač daje kao uzorak. <http://assets.press.princeton.edu/chapters/s8451.pdf> (pročitano 16. 12. 2026.)
4. D. S. Johnson, L. A. McGeoch, „The Traveling Salesman Problem: A Case Study in Local Optimization”, u: E. H. L. Aarts, J. K. Lenstra (ur.), Local Search in Combinatorial Optimization, John Wiley and Sons, 1997, str. 215–310; pročitana preliminarna verzija od 20. 11. 1995. <https://www.cs.ubc.ca/~hutter/previous-earg/EmpAlgReadingGroup/TSP-JohMcg97.pdf> (pročitano 16. 12. 2026.)
5. S. Kirkpatrick, C. D. Gelatt, M. P. Vecchi, „Optimization by Simulated Annealing”, Science, 220(4598), 1983, str. 671–680. <https://www2.stat.duke.edu/~scs/Courses/Stat376/Papers/TemperAnneal/KirkpatrickAnnealScience1983.pdf> (pročitano 16. 12. 2026.)
6. M. Dorigo, V. Maniezzo, A. Colorni, „The Ant System: Optimization by a colony of cooperating agents”, IEEE Transactions on Systems, Man, and Cybernetics, Part B, 26(1), 1996, str. 1–13. <https://www.cs.unibo.it/babaoglu/courses/cas05-06/tutorials/Ant_Colony_Optimization.pdf> (pročitano 16. 12. 2026.)
7. Wikipedia, „Bit array”, Wikipedia, verzija od 2. 8. 2026. (revid 1367290989). <https://en.wikipedia.org/wiki/Bit_array> (pročitano 16. 12. 2026.)

<!-- primjene:end -->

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

Vrijednosti su zadate u odnosu na instancu, pa znače isto na platnu i na mapi. „Prosječna dužina grane” je prosjek udaljenosti svih parova gradova. Kolona „U pseudokodu” kaže kako se parametar zove u fajlovima `pseudocode/*.txt`, gdje se ne koriste imena iz koda.

| Algoritam | Parametar | U pseudokodu | Podrazumijevano | Značenje | Izvor |
|---|---|---|---|---|---|
| `nearest_neighbor` | `start` | polazni grad | 0 | početni grad | |
| `two_opt` | `initial` | početna ruta | ruta najbližeg susjeda iz grada 0 | početna ruta | |
| `simulated_annealing` | `seed` | | 0 | sjeme generatora slučajnih brojeva | |
| | `t0_factor` | faktor početne temperature | 1.0 | početna temperatura = faktor × prosječna dužina grane | izabrano |
| | `cooling` | α, faktor hlađenja | 0.98 | množilac temperature poslije svakog nivoa | podešavanje (`benchmarks/tune.py`) |
| | `moves_per_temp` | p, broj poteza po temperaturi | 20·n | broj poteza po nivou temperature | podešavanje (`benchmarks/tune.py`) |
| | `t_end_factor` | faktor krajnje temperature | 0.001 | kraj kad temperatura padne ispod faktor × prosječna dužina grane | izabrano |
| `ant_colony` | `seed` | | 0 | sjeme generatora slučajnih brojeva | |
| | `ants` | m, broj mrava | min(n, 20) | broj mrava po iteraciji | Dorigo i sar. (1996) koriste n mrava i nalaze da je najbolji broj blizu n; ovdje je ograničen na 20 zbog brzine u browseru |
| | `iterations` | zadati broj iteracija | 100 | broj iteracija | izabrano |
| | `rho` | ρ, udio feromona koji ispari | 0.3 | udio feromona koji isparava po iteraciji | podešavanje (`benchmarks/tune.py`); Dorigo i sar. (1996) ispituju vrijednosti od 0,3 naviše |
| | `pheromone_weight` | α, uticaj feromona | 1.0 | uticaj feromona na izbor grane | Dorigo i sar. (1996) |
| | `distance_weight` | β, uticaj blizine | 5.0 | uticaj blizine na izbor grane | podešavanje (`benchmarks/tune.py`); i kod Doriga i sar. (1996) je 5 u najboljoj kombinaciji |
| | početni feromon | m / L (linija L1) | broj mrava / L | L je dužina rute najbližeg susjeda | izabrano: toliko jedna iteracija nanese na granu kojom prođu svi mravi, ako su im rute dužine L |
| | nanošenje | 1 / dužina rute (linija L8) | 1 / dužina rute | svaki mrav nanosi na grane svoje rute | Stützle i Dorigo (1999), jednačina 1.3 |

Izvori za koloniju mrava, provjereni na tekstu radova:

- M. Dorigo, V. Maniezzo, A. Colorni, „The Ant System: Optimization by a colony of cooperating agents”, *IEEE Transactions on Systems, Man, and Cybernetics, Part B*, 26(1), 1996, str. 1–13. Za varijantu ant-cycle (današnji Ant System) najbolja ispitana kombinacija je α = 1, β = 5, ρ = 0,5 (ispitano je ρ ∈ {0,3; 0,5; 0,7; 0,9; 0,999}); kombinacije α = 1 sa β = 1, 2 i 5 daju isti rezultat na problemu Oliver30; broj mrava je jednak broju gradova. Ovdje su α `pheromone_weight`, β `distance_weight`, ρ `rho`.
- T. Stützle, M. Dorigo, „ACO Algorithms for the Traveling Salesman Problem”, u: K. Miettinen i dr. (ur.), *Evolutionary Algorithms in Engineering and Computer Science*, John Wiley & Sons, 1999. Pravilo izbora grane, isparavanje (0 < ρ ≤ 1), nanošenje 1 / dužina rute i polazak mrava iz nasumičnih gradova.

Knjiga M. Dorigo, T. Stützle, *Ant Colony Optimization* (MIT Press, 2004) nije bila dostupna za provjeru, pa se nijedna vrijednost ovdje ne oslanja na nju. Za simulirano kaljenje ne postoje opšte preporučene vrijednosti.

Podešavanje (`benchmarks/tune.py`, rezultati u `benchmarks/tune_results.csv`) radi na nasumičnim instancama čija se sjemena ne koriste u mjerenjima: 5 instanci po veličini i 3 sjemena algoritma. Kaljenje se podešava na 30 i 60 gradova (30 pokretanja po kombinaciji), a kolonija mrava na 30, 60, 100 i 200 gradova (60 pokretanja po kombinaciji). Najbolja je kombinacija sa najkraćom prosječnom rutom među onima koje su najviše dvostruko sporije od polazne. Ona se usvaja samo ako je razlika veća od šuma: svako pokretanje se upari sa pokretanjem polazne kombinacije na istoj instanci i sa istim sjemenom, i traži se da prosječno skraćenje bude veće od dvije standardne greške te uparene razlike.

Za kaljenje je polazna kombinacija (`cooling` 0.98, `moves_per_temp` 20·n) i najbolja u okviru dozvoljenog vremena; sporije kombinacije daju nešto kraće rute, ali prelaze dvostruko vrijeme.

Kolonija mrava je prvo podešavana samo na 30 i 60 gradova, gdje se kombinacije ne razlikuju više od šuma, pa je skup proširen na 100 i 200 gradova. Na proširenom skupu je najkraću prosječnu rutu dala kombinacija `distance_weight` 5 i `rho` 0.3: uparena razlika prema polaznoj (3 i 0.5) je −0,92 % uz standardnu grešku 0,24 %, što je iznad praga od dvije standardne greške, pa je usvojena; vrijeme je isto. Dobitak raste sa veličinom instance: +0,20 ± 0,24 % za n = 30, −0,21 ± 0,46 % za n = 60, −1,37 ± 0,43 % za n = 100 i −2,31 ± 0,45 % za n = 200. Presudan je `distance_weight`: sve tri kombinacije sa vrijednošću 5 su bolje od polazne (među sobom se ne razlikuju pouzdano), a sve tri sa vrijednošću 2 su lošije. U `tune_results.csv` oznaka `default` stoji uz kombinaciju koja je bila polazna u trenutku podešavanja (3 i 0.5).

Težina grane u koloniji mrava ograničena je odozgo na konačnu vrijednost, pa veliki `distance_weight` uz gradove na istoj poziciji ne izaziva prekoračenje.

## Rezultati mjerenja

Mjereno 16. 12. 2026. na Apple silicon računaru (arm64, macOS 27.3), CPython 3.12.16. Mjeri se `solve()`, bez pravljenja matrice udaljenosti; za svaku instancu uzima se najmanje vrijeme ponovljenih pokretanja, a za svaki par (algoritam, n) medijana preko 10 nasumičnih instanci. Kad neko pokretanje potraje duže od 10 sekundi, mjerenje te veličine staje poslije najmanje 3 instance; broj instanci je upisan uz svaki red (3 ili 4 za najveće veličine tačnih algoritama). Svi brojevi su u `web/data/benchmarks.json` i `benchmarks/results.csv`, a slike u `benchmarks/figures/`.

**Tačni algoritmi.** Veličina raste od n = 4 dok jedno pokretanje staje u 60 sekundi i 2 GB.

| Algoritam | Najveće n | Vrijeme na najvećem n | Izmjereni odnos t(n+1)/t(n) | Teorija |
|---|---|---|---|---|
| Gruba sila | 13 | 55,2 s | 9,9–13,0 (9,9; 10,8; 11,7; 13,0 za n = 9 do 12) | između n i n + 1 |
| Held-Karp | 23 | 22,0 s, 1,66 GB | 2,13–2,26 (2,22; 2,26; 2,13; 2,18 za n = 19 do 22) | oko 2 |
| Grananje i ograničavanje | 19 | 17,8 s (raspon 0,8 do 29,8 s) | 1,8–6,5 (1,8; 6,5; 2,0; 3,5 za n = 15 do 18) | nema; zavisi od instance |

Izmjereni odnos je raspon na četiri najveće izmjerene veličine, sa pojedinačnim vrijednostima u zagradi; isti raspon prikazuje stranica u tabeli rasta (`ratioRange` u `web/js/sections/chart-math.js`). Grubu silu zaustavlja vrijeme (n = 14 bi trajalo oko 12 minuta), Held-Karp memorija (tabela za n = 24 prelazi 2 GB), a grananje i ograničavanje procjena da bi n = 20 prešlo 60 sekundi. Kod grube sile broj ruta raste n puta, a svaka ruta je za jedan grad duža, pa je očekivani odnos između n i n + 1. Odnos kod Held-Karpa je nešto iznad 2 jer složenost O(n²·2ⁿ) daje 2·((n+1)/n)². Tabela Held-Karpa rezerviše n·2ⁿ ćelija, a koristi polovinu, jer svaka maska sadrži grad 0; indeks `maska·n + grad` je zadržan zbog jednostavnosti, po cijenu dvostruke memorije (red veličine O(n·2ⁿ) ostaje isti).

**Polinomski algoritmi.** Eksponent je nagib u log-log prikazu, bez veličina ispod n = 50. Uz vrijeme je naveden i eksponent broja osnovnih operacija: to je brojač `work` iz `steps()` (šta se broji piše u odjeljku „Šta broji `work`”), prosjek preko istih 10 instanci. Broj operacija ne zavisi od računara, pa pokazuje koliko izmjereni rast duguje algoritmu, a koliko računaru.

| Algoritam | Veličine | Eksponent vremena | Eksponent broja operacija | Teorija |
|---|---|---|---|---|
| MST 2-aproksimacija | 50 do 2000 | 2,15 | 2,00 | 2 |
| Najbliži susjed | 50 do 2000 | 2,20 | 2,00 | 2 |
| Najjeftinije umetanje | 50 do 500 | 2,45 | 2,37 | između 2 i 3 |
| 2-opt | 50 do 500 | 2,50 | 2,28 | 2 po prolazu; broj prolaza raste sa n |
| Simulirano kaljenje | 50 do 500 | 1,31 | 1,57 | 2 (broj poteza raste kao n, prihvaćen potez je O(n)) |
| Kolonija mrava | 50 do 200 | 1,93 | 1,99 | 2 (broj mrava je za n ≥ 20 stalan) |

Odstupanja od teorije:

- **MST i najbliži susjed.** Broj operacija raste tačno kvadratno. Vrijeme raste brže jer jedna operacija postaje skuplja kako matrica udaljenosti raste: nagib vremena između susjednih veličina je 1,9 do 2,0 do n = 200, a 2,2 do 2,6 iznad toga. Matrica za n = 2000 ima 4 miliona brojeva i ne staje u keš procesora; to je najvjerovatniji uzrok, ali nije posebno mjereno.
- **Najjeftinije umetanje.** Eksponent 2,37 je i u broju operacija, dakle potiče od algoritma. Poslije svakog umetanja oni gradovi van rute čije je najbolje mjesto bila upravo raskinuta grana moraju ponovo pregledati cijelu rutu. Da to moraju svi, rast bi bio kubni; da ne mora nijedan, kvadratni.
- **2-opt.** Jedan prolaz je kvadratan, a broj prolaza raste sa n (prosječno 3,3 za n = 50, a 6,5 za n = 500), što daje eksponent 2,28 u broju operacija. Ostatak do 2,50 je isti rast cijene operacije kao kod najbližeg susjeda. Vrijeme uključuje i početnu rutu najbližeg susjeda. Broj zamjena je prosječno 15 za n = 50, a 159 za n = 500.
- **Simulirano kaljenje.** Asimptotski je rast kvadratan: broj poteza je 6840·n, a prihvaćen potez obrće dio rute dužine reda n. U izmjerenom opsegu se to još ne vidi, iz dva razloga. Prihvata se samo oko 10 % poteza, a odbijen potez košta O(1). Uz to se dio rute obrće ugrađenom operacijom nad listom, koja je po elementu mnogo brža od ostatka poteza; zato je eksponent vremena (1,31) manji od eksponenta broja operacija (1,57). Nagib vremena između susjednih veličina raste: 1,05, 1,07 i 1,72 (za 50→100, 100→200 i 200→500). Izmjereni eksponent dakle opisuje ovaj opseg veličina, a ne asimptotsko ponašanje.
- **Kolonija mrava.** Rast je kvadratan u oba mjerila, kako teorija i predviđa.

**Kvalitet.** Odstupanje od optimuma u procentima; za algoritme sa slučajnošću prosjek ± standardno odstupanje preko 10 sjemena. Na malim nasumičnim instancama (n = 6 do 22) optimum računa Held-Karp; na TSPLIB instancama se koristi objavljeni optimum.

| Algoritam | eil51 | berlin52 | kroA100 | ch150 | kroA200 |
|---|---|---|---|---|---|
| MST 2-aproksimacija | 42,0 | 37,9 | 43,4 | 42,7 | 37,0 |
| Najbliži susjed | 20,0 | 19,1 | 30,7 | 25,5 | 22,1 |
| Najjeftinije umetanje | 16,0 | 19,4 | 17,2 | 22,5 | 20,3 |
| 2-opt | 2,8 | 6,9 | 9,2 | 1,8 | 2,3 |
| Simulirano kaljenje | 1,3 ± 1,2 | 1,7 ± 1,4 | 1,4 ± 0,7 | 2,9 ± 0,9 | 4,3 ± 1,3 |
| Kolonija mrava | 6,9 ± 1,3 | 3,2 ± 1,3 | 9,8 ± 1,6 | 4,5 ± 0,8 | 15,5 ± 1,7 |

Heuristike rade sa različitim budžetom rada, pa kvalitet treba čitati uz vrijeme: na kroA200 2-opt traje oko 4 ms, kaljenje 0,3 s, a kolonija mrava 1,7 s (slika `kvalitet_naspram_vremena`). Vrijeme na TSPLIB instancama je najmanje od ponovljenih pokretanja za determinističke algoritme, a prosjek po sjemenima za algoritme sa slučajnošću.

Kolonija mrava zaostaje na većim instancama jer osnovni Ant System sa 20 mrava i 100 iteracija nema lokalnu pretragu.

## Korišćenje AI alata

U izradi ovog projekta korišćen je AI alat Claude Code (Anthropic). Alat je, po uputstvima autora, razradio plan rada i metodologiju mjerenja i napisao kod, testove, stranicu i dokumentaciju; komitovi u istoriji repozitorijuma nose njegov potpis. Autor je izabrao temu i obim algoritama, odobravao plan i dizajn stranice i odgovara za tačnost rada.

## Licenca

Kod i tekst napisani za ovaj projekat su pod licencom MIT (fajl `LICENSE`). Tuđi fajlovi zadržavaju svoje licence i nisu njome obuhvaćeni; spisak je u odjeljku „Tuđi kod i podaci” na kraju ovog dokumenta.

## Stranica

Statična stranica u `web/` izvršava isti paket `tsp` u browseru i prikazuje rad algoritama korak po korak. Ima sedam sekcija: uvod, problem, laboratoriju (gradovi se postavljaju klikom; pusti, pauza, korak, brzina; opis koraka, pseudokod i statistika), trku svih algoritama po zajedničkoj mjeri rada, mjerenja (grafikoni iz `web/data/benchmarks.json`), mapu (dostava po Crnoj Gori nad vazdušnim udaljenostima) i kraj sa literaturom. Radi bez interneta: ništa se ne učitava sa druge adrese. Pravljena je za prozor širine 1280 px ili više, u tamnoj i svijetloj temi.

### Pokretanje

```
python3 -m http.server 8000      # u korijenu repozitorija
```

Stranica je na `http://localhost:8000/web/`; korijenska adresa `http://localhost:8000/` preusmjerava na nju (`index.html`). Otvaranje fajla direktno sa diska ne radi, jer browser tada ne dozvoljava module ni pozadinsku nit. Potreban je aktuelan Chrome ili Firefox (browser sa modulskom pozadinskom niti); provjereno u Chrome-u 159.

### Kako radi

- Python se izvršava kroz Pyodide (CPython preveden u WebAssembly) u pozadinskoj niti (`web/js/engine/worker.js`), pa stranica ne staje dok algoritam računa. Nit učita Pyodide iz `web/vendor/pyodide/`, zatim fajlove paketa `tsp/` sa spiska `web/js/engine/py-files.json` i tanak sloj `web/py/tsp_web.py`.
- Koraci stižu na zahtjev: `tsp_web.py` drži generator `steps()` i vraća pakete koraka kao JSON tekst; `web/js/engine/bridge.js` ih traži, a `web/js/player.js` ih isporučuje u ritmu izabrane brzine. Odgovor pokretanja koje je u međuvremenu otkazano se odbacuje.
- Svaki algoritam ima modul u `web/js/render/algos/` koji korake svodi na stanje i crta ga na platnu (`web/js/render/stage.js`). Brojači i statistika čitaju se iz polja koraka (`work`, `routes`, `states`, …), ne brojanjem koraka.
- Nema koraka izgradnje, okvira ni CDN-a: fajlovi u repozitoriju su oni koje browser učitava. Fajl `.nojekyll` je tu da GitHub Pages servira i `tsp/__init__.py`.
- Adresa repozitorija za dugme u sekciji „Kraj” stoji na jednom mjestu, u `web/js/config.js` (`REPO_URL`); uz prazan tekst dugme se ne prikazuje.

### Granice broja gradova

Granice su zaključane mjerenjem u browseru (`benchmarks/browser/README.md`) i stoje samo u `web/js/limits.js`. Iznad kolone „svaki korak” prikazuje se uzorak koraka, a brojači i dalje broje sve.

| Algoritam | Najviše gradova | Svaki korak do |
|---|---:|---:|
| Gruba sila | 11 | 7 |
| Held-Karp | 19 | 7 |
| Grananje i ograničavanje | 14 | 9 |
| MST 2-aproksimacija | 200 | 200 |
| Najbliži susjed | 200 | 200 |
| Najjeftinije umetanje | 200 | 30 |
| 2-opt | 200 | 30 |
| Simulirano kaljenje | 200 | 7 |
| Kolonija mrava | 60 | 60 |

Granice su niže nego u komandnoj liniji jer je Python u browseru sporiji, a posjetilac ne treba da čeka duže od oko 10 sekundi.

### Testovi stranice

```
node --test 'web/tests/*.test.js'   # čisti JavaScript moduli (Node 22 ili noviji)
uv run pytest                        # uključuje Python sloj, podatke i statične provjere stranice
```

`tests/test_web_static.py` provjerava da stranica ne traži ništa sa druge adrese, da fontovi imaju naša slova, da svaki algoritam ima modul i pseudokod i da korijensko preusmjerenje postoji. Mjerenja u browseru se ponavljaju uz `tools/bench_server.py`; postupak je u `benchmarks/browser/README.md`.

### Razvojne stranice

U `web/dev/`: `motor.html` (učitavanje Pythona i vremena učitavanja), `bench.html` (mjerenja u browseru), `sistem.html` (boje, tipografija i komponente), `algoritam.html` (jedan algoritam nad zadatim primjerom).

### Tuđi kod i podaci

| Šta | Licenca | Gdje piše |
|---|---|---|
| Pyodide 314.0.8 | MPL-2.0 | `web/vendor/README.md`, `web/vendor/pyodide/LICENSE` |
| GSAP 3.15.1 (prelazi) | Standard ‘No Charge’ GSAP License; vlasništvo Webflow-a, ne potpada pod licencu ovog repozitorija | `web/vendor/gsap/README.md`, <https://gsap.com/community/standard-license/> |
| Fontovi Fraunces, IBM Plex Sans i IBM Plex Mono | SIL OFL 1.1 | `web/fonts/README.md` i fajlovi `LICENSE-*.txt` |
| Ikone Lucide | ISC (dio naslijeđen iz projekta Feather: MIT) | `web/assets/LICENSE-Lucide.txt` |
| Obris Crne Gore: Natural Earth | javno vlasništvo | `web/data/SOURCES.md` |
| Koordinate gradova: © OpenStreetMap contributors | ODbL 1.0 | `web/data/SOURCES.md` |

Verzije, izvori i kontrolni zbirovi tuđih fajlova su u `web/vendor/README.md`. Tuđi fajlovi nisu mijenjani. TSPLIB instance za mjerenja se ne čuvaju u repozitoriju; preuzima ih `benchmarks/fetch_tsplib.py`.
