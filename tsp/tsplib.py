"""Čitanje TSPLIB instanci i ruta.

Podržan je samo tip `EDGE_WEIGHT_TYPE : EUC_2D` (koordinate u ravni, udaljenost
zaokružena po TSPLIB pravilu); ostali tipovi se odbijaju uz poruku.
"""

from pathlib import Path

from tsp.core import Instance, Point

SUPPORTED_TYPE = "EUC_2D"


def _read_lines(path: str | Path) -> list[str]:
    """Neprazni redovi fajla, bez razmaka na krajevima."""
    text = Path(path).read_text(encoding="utf-8")
    return [line.strip() for line in text.splitlines() if line.strip()]


def _split_header(lines: list[str], section: str, path: str | Path) -> tuple[dict[str, str], int]:
    """Zaglavlje kao rječnik i indeks prvog reda poslije oznake odjeljka."""
    header: dict[str, str] = {}
    for index, line in enumerate(lines):
        if line == section:
            return header, index + 1
        key, separator, value = line.partition(":")
        if separator:
            header[key.strip().upper()] = value.strip()
    raise ValueError(f"{path}: nedostaje odjeljak {section}")


def load(path: str | Path) -> Instance:
    """Instanca iz TSPLIB fajla tipa EUC_2D, sa metrikom "euc2d"."""
    lines = _read_lines(path)
    header, start = _split_header(lines, "NODE_COORD_SECTION", path)
    kind = header.get("EDGE_WEIGHT_TYPE", "")
    if kind != SUPPORTED_TYPE:
        raise ValueError(
            f"{path}: tip udaljenosti {kind or '(nije naveden)'} nije podržan; "
            f"čitač podržava samo {SUPPORTED_TYPE}"
        )
    points: list[Point] = []
    for line in lines[start:]:
        if line == "EOF":
            break
        parts = line.split()
        if len(parts) != 3:
            raise ValueError(f"{path}: red sa koordinatama nije ispravan: {line!r}")
        if int(parts[0]) != len(points) + 1:
            raise ValueError(f"{path}: gradovi nisu numerisani redom od 1: {line!r}")
        points.append((float(parts[1]), float(parts[2])))
    if "DIMENSION" in header and int(header["DIMENSION"]) != len(points):
        raise ValueError(
            f"{path}: DIMENSION je {header['DIMENSION']}, a fajl sadrži {len(points)} gradova"
        )
    return Instance.from_points(points, "euc2d")


def load_tour(path: str | Path) -> list[int]:
    """Ruta iz TSPLIB fajla tipa TOUR, sa indeksima gradova od 0."""
    lines = _read_lines(path)
    _, start = _split_header(lines, "TOUR_SECTION", path)
    order: list[int] = []
    finished = False
    for line in lines[start:]:
        if line == "EOF" or finished:
            break
        for part in line.split():
            number = int(part)
            if number == -1:
                finished = True
                break
            order.append(number - 1)
    if sorted(order) != list(range(len(order))):
        raise ValueError(f"{path}: ruta nije permutacija gradova 1 do {len(order)}")
    return order
