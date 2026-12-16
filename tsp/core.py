"""Zajednički tipovi: instanca problema, ruta, metrike i kanonski oblik rute."""

import math
import random
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

Point = tuple[float, float]
Metric = Literal["euclid", "haversine", "euc2d"]

# Poboljšanje se prihvata samo ako skraćuje rutu za više od ovog praga.
EPS_IMPROVE = 1e-9
# Donja granica za udaljenost koja stoji u imeniocu.
EPS_DIST = 1e-12
# Srednji poluprečnik Zemlje u kilometrima.
EARTH_RADIUS_KM = 6371.0088


def _euclid(a: Point, b: Point) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _euc2d(a: Point, b: Point) -> float:
    # TSPLIB pravilo: zaokruživanje na najbliži cijeli broj preko int(x + 0.5).
    return float(int(math.hypot(a[0] - b[0], a[1] - b[1]) + 0.5))


def _haversine(a: Point, b: Point) -> float:
    # Tačke su (širina, dužina) u stepenima; rezultat je u kilometrima.
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    # Zaokruživanje može izbaciti h iz [0, 1], pa asin ne bi bio definisan.
    h = min(1.0, max(0.0, h))
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(h))


_METRICS = {"euclid": _euclid, "euc2d": _euc2d, "haversine": _haversine}


@dataclass(frozen=True)
class Instance:
    """Instanca problema: tačke i unaprijed izračunata simetrična matrica udaljenosti."""

    points: tuple[Point, ...]
    dist: tuple[tuple[float, ...], ...]
    metric: Metric

    @classmethod
    def from_points(cls, points: Sequence[Point], metric: Metric = "euclid") -> "Instance":
        """Pravi instancu iz tačaka; odbija nepoznatu metriku i koordinate koje nisu konačne."""
        if metric not in _METRICS:
            known = ", ".join(sorted(_METRICS))
            raise ValueError(f"nepoznata metrika {metric!r}; dozvoljene su: {known}")
        pts: list[Point] = []
        for index, point in enumerate(points):
            if len(point) != 2:
                raise ValueError(f"tačka {index} mora imati tačno dvije koordinate")
            x, y = float(point[0]), float(point[1])
            if not (math.isfinite(x) and math.isfinite(y)):
                raise ValueError(f"tačka {index} ima koordinatu koja nije konačan broj")
            pts.append((x, y))
        distance = _METRICS[metric]
        n = len(pts)
        rows = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(i + 1, n):
                d = distance(pts[i], pts[j])
                rows[i][j] = d
                rows[j][i] = d
        return cls(tuple(pts), tuple(tuple(row) for row in rows), metric)

    @property
    def n(self) -> int:
        """Broj gradova."""
        return len(self.points)

    @property
    def mean_edge(self) -> float:
        """Prosječna udaljenost svih parova gradova; 0.0 ako je gradova manje od dva."""
        n = self.n
        if n < 2:
            return 0.0
        total = sum(self.dist[i][j] for i in range(n) for j in range(i + 1, n))
        return total / (n * (n - 1) / 2)

    @property
    def is_degenerate(self) -> bool:
        """Da li su sve udaljenosti u instanci jednake nuli."""
        return not any(d != 0.0 for row in self.dist for d in row)


@dataclass(frozen=True)
class Tour:
    """Zatvorena ruta: redosljed gradova i ukupna dužina."""

    order: tuple[int, ...]
    length: float


def tour_length(instance: Instance, order: Sequence[int]) -> float:
    """Dužina zatvorene rute, izračunata nezavisno od algoritma koji ju je našao."""
    n = len(order)
    if n <= 1:
        return 0.0
    dist = instance.dist
    # Indeks -1 zatvara rutu; za n = 2 to daje dvostruku udaljenost.
    return sum(dist[order[i - 1]][order[i]] for i in range(n))


def canonical(order: Sequence[int]) -> tuple[int, ...]:
    """Kanonski oblik: počinje gradom 0, a drugi grad je manjeg indeksa od posljednjeg."""
    n = len(order)
    if n <= 2:
        return tuple(sorted(order))
    start = list(order).index(0)
    rotated = [order[(start + k) % n] for k in range(n)]
    if rotated[1] > rotated[-1]:
        rotated[1:] = rotated[:0:-1]
    return tuple(rotated)


def make_tour(instance: Instance, order: Sequence[int]) -> Tour:
    """Pravi rutu u kanonskom obliku i računa joj dužinu."""
    canon = canonical(order)
    return Tour(canon, tour_length(instance, canon))


def trivial_tour(instance: Instance) -> Tour | None:
    """Ruta 0, 1, …, n−1 kad nema šta da se bira (n ≤ 3 ili su sve udaljenosti 0)."""
    if instance.n <= 3 or instance.is_degenerate:
        order = tuple(range(instance.n))
        return Tour(order, tour_length(instance, order))
    return None


def random_instance(n: int, seed: int, metric: Metric = "euclid") -> Instance:
    """Nasumična instanca: n tačaka ravnomjerno u [0, 1)², određena sjemenom."""
    rng = random.Random(seed)
    points = [(rng.random(), rng.random()) for _ in range(n)]
    return Instance.from_points(points, metric)


def require_int(name: str, value: object) -> None:
    """Odbija vrijednost parametra koja nije cijeli broj (npr. 2.5 iz komandne linije)."""
    if not isinstance(value, int):
        # Neispravan parametar je po ugovoru uvijek ValueError, pa i kad je pogrešnog tipa.
        raise ValueError(f"{name} mora biti cijeli broj, a zadato je {value!r}")  # noqa: TRY004


def shuffled[T](items: Sequence[T], rng: random.Random) -> list[T]:
    """Vraća izmiješanu kopiju niza (Fisher-Yates); koristi samo rng.random()."""
    result = list(items)
    for i in range(len(result) - 1, 0, -1):
        j = int(rng.random() * (i + 1))
        result[i], result[j] = result[j], result[i]
    return result
