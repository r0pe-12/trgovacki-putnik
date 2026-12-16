"""Slike za izvještaj i slajdove, iz `web/data/benchmarks.json`.

    python -m benchmarks.figures

Svaka slika se čuva kao PDF i PNG u `benchmarks/figures/`. Slike su bez naslova:
naslov ide u potpis u izvještaju. Boja označava grupu algoritma i ista je na svim
slikama; algoritmi iste grupe razlikuju se oznakom i vrstom linije.
"""

import argparse
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.ticker import MaxNLocator

from benchmarks import fetch_tsplib
from tsp import tsplib
from tsp.core import Instance, tour_length
from tsp.examples import SCHOOL, SCHOOL_NAMES
from tsp.registry import ALGORITHMS

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_JSON = ROOT / "web" / "data" / "benchmarks.json"
DEFAULT_OUT = ROOT / "benchmarks" / "figures"

GROUP_COLORS: dict[str, str] = {
    "exact": "#1f77b4",
    "approx": "#9467bd",
    "constructive": "#2ca02c",
    "local": "#ff7f0e",
    "meta": "#d62728",
}
OPTIMAL_COLOR = "#333333"
# Oznaka i vrsta linije razlikuju algoritme unutar iste grupe.
MARKERS: dict[str, str] = {
    "brute_force": "o",
    "held_karp": "s",
    "branch_and_bound": "^",
    "mst_approx": "D",
    "nearest_neighbor": "o",
    "cheapest_insertion": "s",
    "two_opt": "v",
    "simulated_annealing": "o",
    "ant_colony": "s",
}
LINES: dict[str, str] = {
    "brute_force": "-",
    "held_karp": "--",
    "branch_and_bound": ":",
    "mst_approx": "-",
    "nearest_neighbor": "-",
    "cheapest_insertion": "--",
    "two_opt": "-",
    "simulated_annealing": "-",
    "ant_colony": "--",
}
HATCHES: dict[str, str] = {"cheapest_insertion": "//", "ant_colony": "//"}


def color_of(name: str) -> str:
    """Boja grupe kojoj algoritam pripada."""
    return GROUP_COLORS[ALGORITHMS[name].group]


def style_of(name: str) -> dict[str, Any]:
    """Zajednički stil linije jednog algoritma."""
    return {"color": color_of(name), "marker": MARKERS[name], "linestyle": LINES[name]}


def number(value: float, digits: int = 2) -> str:
    """Broj sa decimalnim zarezom."""
    return f"{value:.{digits}f}".replace(".", ",")


def rows_of(rows: Sequence[dict[str, Any]], name: str) -> list[dict[str, Any]]:
    """Redovi jednog algoritma, po rastućem n."""
    return sorted((row for row in rows if row["algo"] == name), key=lambda row: row["n"])


def save(figure: Figure, out_dir: Path, name: str) -> list[Path]:
    """Čuva sliku kao PDF i PNG."""
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = [out_dir / f"{name}.pdf", out_dir / f"{name}.png"]
    figure.tight_layout()
    for path in paths:
        # Odsijeca prazan prostor oko crteža (rute imaju zadat odnos stranica).
        figure.savefig(path, dpi=200, bbox_inches="tight", pad_inches=0.05)
    plt.close(figure)
    return paths


def legend_above(axes: Axes, columns: int = 3) -> None:
    """Legenda iznad crteža, da ne prekriva podatke."""
    axes.legend(
        fontsize=8, ncol=columns, loc="lower center", bbox_to_anchor=(0.5, 1.01), frameon=False
    )


def exact_times(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Vrijeme tačnih algoritama; kod grananja i ograničavanja i raspon po instancama."""
    figure, axes = plt.subplots(figsize=(6.4, 4.2))
    for name, info in ALGORITHMS.items():
        rows = rows_of(data["time"], name)
        if not info.exact or not rows:
            continue
        sizes = [row["n"] for row in rows]
        axes.plot(sizes, [row["median_s"] for row in rows], label=info.title, **style_of(name))
        if name == "branch_and_bound":
            axes.fill_between(
                sizes,
                [row["min_s"] for row in rows],
                [row["max_s"] for row in rows],
                color=color_of(name),
                alpha=0.15,
                label="Grananje i ograničavanje: raspon",
            )
    axes.set_yscale("log")
    axes.set_xlabel("Broj gradova n")
    axes.xaxis.set_major_locator(MaxNLocator(integer=True))
    axes.set_ylabel("Vrijeme (s), medijana")
    axes.grid(True, which="major", alpha=0.3)
    axes.legend()
    return save(figure, out_dir, "vrijeme_tacni")


def heuristic_times(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Vrijeme polinomskih algoritama u log-log prikazu, sa izmjerenim eksponentom."""
    exponents = {row["algo"]: row["value"] for row in data["growth"] if row["kind"] == "exponent"}
    figure, axes = plt.subplots(figsize=(6.4, 4.2))
    for name, info in ALGORITHMS.items():
        rows = rows_of(data["time"], name)
        if info.exact or not rows:
            continue
        label = info.title
        if name in exponents:
            label += f" (eksponent {number(exponents[name])})"
        axes.plot(
            [row["n"] for row in rows],
            [row["median_s"] for row in rows],
            label=label,
            **style_of(name),
        )
    axes.set_xscale("log")
    axes.set_yscale("log")
    axes.set_xlabel("Broj gradova n")
    axes.set_ylabel("Vrijeme (s), medijana")
    axes.grid(True, which="major", alpha=0.3)
    axes.legend(fontsize=8)
    return save(figure, out_dir, "vrijeme_heuristike")


def held_karp_memory(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Vršna memorija Held-Karpa, uz vrijeme na desnoj osi."""
    figure, axes = plt.subplots(figsize=(6.4, 4.2))
    memory = sorted(data["memory"], key=lambda row: row["n"])
    color = color_of("held_karp")
    axes.plot(
        [row["n"] for row in memory],
        [row["peak_mb"] for row in memory],
        color=color,
        marker="s",
        label="Vršna memorija",
    )
    axes.set_yscale("log")
    axes.set_xlabel("Broj gradova n")
    axes.xaxis.set_major_locator(MaxNLocator(integer=True))
    axes.set_ylabel("Vršna memorija (MB)")
    axes.grid(True, which="major", alpha=0.3)
    right = axes.twinx()
    times = rows_of(data["time"], "held_karp")
    right.plot(
        [row["n"] for row in times],
        [row["median_s"] for row in times],
        color=OPTIMAL_COLOR,
        marker="o",
        linestyle="--",
        label="Vrijeme",
    )
    right.set_yscale("log")
    right.set_ylabel("Vrijeme (s), medijana")
    handles = axes.get_legend_handles_labels()[0] + right.get_legend_handles_labels()[0]
    axes.legend(handles, [handle.get_label() for handle in handles], loc="upper left")
    return save(figure, out_dir, "memorija_held_karp")


def quality_small(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Odstupanje od optimuma na malim nasumičnim instancama.

    Stubići su ± standardno odstupanje; donji kraj je odsječen na 0, jer odstupanje
    od optimuma ne može biti negativno. Algoritmi su malo razmaknuti po x osi da
    se stubići ne prekrivaju.
    """
    figure, axes = plt.subplots(figsize=(6.4, 4.4))
    names = [name for name in ALGORITHMS if rows_of(data["quality_small"], name)]
    for position, name in enumerate(names):
        rows = rows_of(data["quality_small"], name)
        shift = (position - (len(names) - 1) / 2) * 0.12
        means = [row["gap_mean"] for row in rows]
        spreads = [row["gap_std"] for row in rows]
        axes.errorbar(
            [row["n"] + shift for row in rows],
            means,
            yerr=[[min(spread, mean) for spread, mean in zip(spreads, means)], spreads],
            label=ALGORITHMS[name].title,
            capsize=2,
            elinewidth=0.8,
            markersize=5,
            **style_of(name),
        )
    axes.set_xlabel("Broj gradova n")
    axes.xaxis.set_major_locator(MaxNLocator(integer=True))
    axes.set_ylabel("Odstupanje od optimuma (%)")
    axes.set_ylim(bottom=-1)
    axes.grid(True, alpha=0.3)
    legend_above(axes)
    return save(figure, out_dir, "kvalitet_mali")


def quality_tsplib(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Odstupanje od objavljenog optimuma na TSPLIB instancama, stubići po algoritmu.

    Rasipanje (± standardno odstupanje preko sjemena) se crta samo algoritmima sa slučajnošću.
    """
    rows = data["quality_tsplib"]
    instances = list(dict.fromkeys(row["instance"] for row in rows))
    names = [name for name in ALGORITHMS if any(row["algo"] == name for row in rows)]
    figure, axes = plt.subplots(figsize=(7.2, 4.2))
    width = 0.8 / len(names)
    for position, name in enumerate(names):
        by_instance = {row["instance"]: row for row in rows if row["algo"] == name}
        xs = [index + position * width for index, key in enumerate(instances) if key in by_instance]
        found = [by_instance[key] for key in instances if key in by_instance]
        axes.bar(
            xs,
            [row["gap_mean"] for row in found],
            width=width,
            yerr=[row["gap_std"] for row in found] if ALGORITHMS[name].randomized else None,
            color=color_of(name),
            edgecolor="white",
            hatch=HATCHES.get(name),
            capsize=2,
            label=ALGORITHMS[name].title,
        )
    axes.set_xticks([index + 0.4 - width / 2 for index in range(len(instances))])
    axes.set_xticklabels(instances)
    axes.set_xlabel("TSPLIB instanca")
    axes.set_ylabel("Odstupanje od optimuma (%)")
    axes.grid(True, axis="y", alpha=0.3)
    legend_above(axes)
    return save(figure, out_dir, "kvalitet_tsplib")


def quality_vs_time(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """Svaki algoritam je jedna tačka po TSPLIB instanci: vrijeme i odstupanje."""
    figure, axes = plt.subplots(figsize=(6.4, 4.2))
    for name, info in ALGORITHMS.items():
        rows = rows_of(data["quality_tsplib"], name)
        if not rows:
            continue
        axes.scatter(
            [row["time_s"] for row in rows],
            [row["gap_mean"] for row in rows],
            color=color_of(name),
            marker=MARKERS[name],
            facecolors="none" if name in HATCHES else color_of(name),
            label=info.title,
        )
    axes.set_xscale("log")
    axes.set_xlabel("Vrijeme (s)")
    axes.set_ylabel("Odstupanje od optimuma (%)")
    axes.grid(True, which="major", alpha=0.3)
    axes.legend(fontsize=8)
    return save(figure, out_dir, "kvalitet_naspram_vremena")


def draw_tour(
    axes: Axes,
    instance: Instance,
    order: Sequence[int],
    color: str,
    caption: str,
    names: Sequence[str] | None = None,
) -> None:
    """Crta jednu zatvorenu rutu; opis ide ispod crteža."""
    closed = [*order, order[0]]
    axes.plot(
        [instance.points[city][0] for city in closed],
        [instance.points[city][1] for city in closed],
        color=color,
        linewidth=1.2,
        marker="o",
        markersize=3 if names is None else 6,
    )
    if names is not None:
        for city, name in enumerate(names):
            axes.annotate(
                name, instance.points[city], textcoords="offset points", xytext=(6, 6), fontsize=10
            )
    axes.set_aspect("equal")
    axes.set_xticks([])
    axes.set_yticks([])
    # Imena gradova stoje desno iznad tačke, pa im treba više mjesta do okvira.
    axes.margins(0.12 if names is None else 0.22)
    digits = 2 if instance.metric == "euclid" else 0
    axes.set_xlabel(f"{caption}\ndužina {number(tour_length(instance, order), digits)}")


def school_tours(out_dir: Path) -> list[Path]:
    """Školski primjer: optimalna ruta, najbliži susjed i ruta poslije 2-opta."""
    panels = [
        ("Optimalna ruta", "held_karp", OPTIMAL_COLOR),
        ("Najbliži susjed", "nearest_neighbor", color_of("nearest_neighbor")),
        ("Poslije 2-opta", "two_opt", color_of("two_opt")),
    ]
    figure, all_axes = plt.subplots(1, 3, figsize=(9.6, 3.6))
    for axes, (caption, name, color) in zip(all_axes, panels):
        order = ALGORITHMS[name].solve(SCHOOL).order
        draw_tour(axes, SCHOOL, order, color, caption, SCHOOL_NAMES)
    return save(figure, out_dir, "skolski_primjer_rute")


def berlin52_tours(data: dict[str, Any], out_dir: Path) -> list[Path]:
    """berlin52: najbliži susjed, 2-opt, najbolja metaheuristika i optimalna ruta."""
    instance = tsplib.load(fetch_tsplib.instance_path("berlin52"))
    optimal = tsplib.load_tour(fetch_tsplib.tour_path("berlin52"))
    meta = [
        row
        for row in data["quality_tsplib"]
        if row["instance"] == "berlin52" and ALGORITHMS[row["algo"]].group == "meta"
    ]
    best_meta = min(meta, key=lambda row: row["gap_mean"])["algo"] if meta else "ant_colony"
    panels = [
        (
            "Najbliži susjed",
            ALGORITHMS["nearest_neighbor"].solve(instance).order,
            "nearest_neighbor",
        ),
        ("2-opt", ALGORITHMS["two_opt"].solve(instance).order, "two_opt"),
        (
            f"{ALGORITHMS[best_meta].title} (sjeme 0)",
            ALGORITHMS[best_meta].solve(instance, seed=0).order,
            best_meta,
        ),
        ("Optimalna ruta", optimal, None),
    ]
    figure, all_axes = plt.subplots(1, 4, figsize=(12.8, 3.6))
    for axes, (caption, order, name) in zip(all_axes, panels):
        color = OPTIMAL_COLOR if name is None else color_of(name)
        draw_tour(axes, instance, order, color, caption)
    return save(figure, out_dir, "berlin52_rute")


def build(json_path: Path = DEFAULT_JSON, out_dir: Path = DEFAULT_OUT) -> list[Path]:
    """Pravi sve slike za koje postoje podaci; vraća spisak napravljenih fajlova."""
    data = json.loads(json_path.read_text(encoding="utf-8"))
    created = exact_times(data, out_dir)
    created += heuristic_times(data, out_dir)
    if data["memory"]:
        created += held_karp_memory(data, out_dir)
    if data["quality_small"]:
        created += quality_small(data, out_dir)
    created += school_tours(out_dir)
    if data["quality_tsplib"]:
        created += quality_tsplib(data, out_dir)
        created += quality_vs_time(data, out_dir)
    berlin = fetch_tsplib.instance_path("berlin52").exists()
    if data["quality_tsplib"] and berlin and fetch_tsplib.tour_path("berlin52").exists():
        created += berlin52_tours(data, out_dir)
    return created


def main() -> None:
    parser = argparse.ArgumentParser(description="Slike iz rezultata mjerenja.")
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON, help="ulazni JSON")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="folder za slike")
    args = parser.parse_args()
    for path in build(args.json, args.out):
        print(path)


if __name__ == "__main__":
    main()
