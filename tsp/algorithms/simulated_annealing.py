"""Simulirano kaljenje: nasumične 2-opt zamjene uz geometrijsko hlađenje.

Lošiji potez se prihvata sa vjerovatnoćom e^(−Δ/T). Složenost je
O(broj poteza · n), jer obrtanje dijela rute košta O(n).
"""

import math
import random

from tsp.core import (
    EPS_IMPROVE,
    Instance,
    Tour,
    make_tour,
    require_int,
    shuffled,
    tour_length,
    trivial_tour,
)


def check_params(
    t0_factor: float, cooling: float, moves_per_temp: int | None, t_end_factor: float
) -> None:
    """Odbija parametre uz koje hlađenje ne bi završilo ili ne bi imalo smisla."""
    if not (math.isfinite(t0_factor) and t0_factor > 0):
        raise ValueError(f"t0_factor mora biti konačan i veći od 0, a zadato je {t0_factor}")
    if not 0 < cooling < 1:
        raise ValueError(f"cooling mora biti između 0 i 1 (bez granica), a zadato je {cooling}")
    if moves_per_temp is not None:
        require_int("moves_per_temp", moves_per_temp)
        if moves_per_temp < 1:
            raise ValueError(f"moves_per_temp mora biti najmanje 1, a zadato je {moves_per_temp}")
    if not 0 < t_end_factor < 1:
        raise ValueError(
            f"t_end_factor mora biti između 0 i 1 (bez granica), a zadato je {t_end_factor}"
        )
    if t_end_factor > t0_factor:
        # Krajnja temperatura iznad početne: hlađenje ne bi napravilo nijedan potez.
        raise ValueError(
            f"t_end_factor ({t_end_factor}) ne smije biti veći od t0_factor ({t0_factor})"
        )


def level_count(t_start: float, t_end: float, cooling: float) -> int:
    """Broj nivoa temperature: hlađenje staje kad temperatura padne ispod t_end."""
    levels = 0
    temperature = t_start
    while temperature >= t_end:
        levels += 1
        temperature *= cooling
    return levels


def solve(
    instance: Instance,
    seed: int = 0,
    t0_factor: float = 1.0,
    cooling: float = 0.98,
    moves_per_temp: int | None = None,
    t_end_factor: float = 0.001,
) -> Tour:
    """Najbolja ruta nađena tokom hlađenja (ne posljednja)."""
    check_params(t0_factor, cooling, moves_per_temp, t_end_factor)
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    n = instance.n
    dist = instance.dist
    rng = random.Random(seed)
    per_level = 20 * n if moves_per_temp is None else moves_per_temp
    order = shuffled(range(n), rng)
    length = tour_length(instance, order)
    best_order = list(order)
    best_length = length
    temperature = t0_factor * instance.mean_edge
    t_end = t_end_factor * instance.mean_edge
    while temperature >= t_end:
        for _ in range(per_level):
            # Dvije grane bez zajedničkog grada: (i, i+1) i (j, j+1), sa j ≥ i + 2.
            i = int(rng.random() * n)
            j = (i + 2 + int(rng.random() * (n - 3))) % n
            if i > j:
                i, j = j, i
            a = order[i]
            b = order[i + 1]
            c = order[j]
            d = order[(j + 1) % n]
            delta = dist[a][c] + dist[b][d] - dist[a][b] - dist[c][d]
            if delta <= 0 or rng.random() < math.exp(-delta / temperature):
                order[i + 1 : j + 1] = order[j:i:-1]
                length += delta
                if length < best_length - EPS_IMPROVE:
                    best_order = list(order)
                    best_length = length
        temperature *= cooling
    return make_tour(instance, best_order)
