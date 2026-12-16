# TSPLIB instance

Izvor: TSPLIB (G. Reinelt, Univerzitet u Hajdelbergu),
<https://comopt.ifi.uni-heidelberg.de/software/TSPLIB95/>. Pregledano 16. 12. 2026.

| Instanca | n | Tip udaljenosti | Optimum | Objavljena optimalna ruta |
|---|---|---|---|---|
| `eil51` | 51 | EUC_2D | 426 | da |
| `berlin52` | 52 | EUC_2D | 7542 | da |
| `kroA100` | 100 | EUC_2D | 21282 | da |
| `ch150` | 150 | EUC_2D | 6528 | da |
| `kroA200` | 200 | EUC_2D | 29368 | ne |

Optimumi su provjereni na zvaničnom spisku „Optimal solutions for symmetric TSPs”
(`tsp/TSP-BEST.html` na istoj adresi) i poklapaju se sa vrijednostima iz speca.

## Zašto fajlovi nisu u repozitorijumu

Stranice TSPLIB-a (početna, FAQ, spisak instanci) ne navode licencu ni uslove
dijeljenja. Pošto dijeljenje nije izričito dozvoljeno, fajlovi `*.tsp` i `*.tour`
se ne čuvaju ovdje (navedeni su u `.gitignore`), već ih sa zvaničnog sajta preuzima

```
uv run python -m benchmarks.fetch_tsplib
```

Skripta preuzima `<ime>.tsp.gz` i `<ime>.opt.tour.gz` iz foldera `tsp/` i raspakuje
ih u ovaj folder. Mjerenja i slike preskaču instance koje nisu preuzete.
