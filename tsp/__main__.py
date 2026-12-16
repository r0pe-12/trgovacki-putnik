"""Ulaz iz komandne linije: `python -m tsp --algo held_karp --n 12 --seed 1`."""

import argparse
import sys
import time
from collections.abc import Sequence
from typing import Any

from tsp import tsplib
from tsp.core import Instance, random_instance
from tsp.examples import SCHOOL
from tsp.registry import ALGORITHMS, AlgorithmInfo


class UsageError(Exception):
    """Greška korisnika: ispisuje se poruka i vraća izlazni kod 2."""


def build_parser() -> argparse.ArgumentParser:
    """Opis argumenata komandne linije."""
    parser = argparse.ArgumentParser(
        prog="python -m tsp", description="Algoritmi za problem trgovačkog putnika."
    )
    parser.add_argument("--algo", required=True, choices=list(ALGORITHMS), help="algoritam")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--n", type=int, help="nasumična instanca sa N gradova")
    source.add_argument("--file", help="TSPLIB fajl tipa EUC_2D")
    source.add_argument("--example", action="store_true", help="školski primjer sa 5 gradova")
    parser.add_argument("--seed", type=int, default=0, help="sjeme nasumične instance")
    parser.add_argument(
        "--metric", choices=["euclid", "haversine", "euc2d"], help="metrika (ne važi uz --file)"
    )
    parser.add_argument(
        "--param",
        action="append",
        default=[],
        metavar="IME=VRIJEDNOST",
        help="parametar algoritma; može se ponoviti",
    )
    parser.add_argument("--trace", action="store_true", help="ispiši korake algoritma")
    parser.add_argument("--force", action="store_true", help="dozvoli preveliku instancu")
    return parser


def make_instance(args: argparse.Namespace) -> Instance:
    """Instanca prema izabranom izvoru: --n, --file ili --example."""
    if args.file is not None:
        if args.metric is not None:
            raise UsageError("--metric ne važi uz --file: TSPLIB fajl određuje metriku")
        try:
            return tsplib.load(args.file)
        except OSError as error:
            raise UsageError(f"fajl se ne može pročitati: {error}") from error
        except ValueError as error:
            raise UsageError(str(error)) from error
    metric = args.metric or "euclid"
    try:
        if args.example:
            return SCHOOL if metric == "euclid" else Instance.from_points(SCHOOL.points, metric)
        if args.n < 0:
            raise UsageError(f"--n ne smije biti negativno, a zadato je {args.n}")
        return random_instance(args.n, args.seed, metric)
    except ValueError as error:
        raise UsageError(str(error)) from error


def param_names(info: AlgorithmInfo) -> tuple[str, ...]:
    """Imena parametara funkcije solve, bez instance."""
    code = info.solve.__code__
    return code.co_varnames[1 : code.co_argcount + code.co_kwonlyargcount]


def parse_params(info: AlgorithmInfo, items: Sequence[str]) -> dict[str, int | float]:
    """Pretvara parove ime=vrijednost u parametre; vrijednost je int, inače float."""
    allowed = param_names(info)
    params: dict[str, int | float] = {}
    for item in items:
        name, separator, text = item.partition("=")
        if not separator:
            raise UsageError(f"--param traži oblik ime=vrijednost, a zadato je {item!r}")
        if name not in allowed:
            known = ", ".join(allowed) if allowed else "nema parametara"
            raise UsageError(f"algoritam {info.name} nema parametar {name!r} (dozvoljeni: {known})")
        try:
            params[name] = int(text)
        except ValueError:
            try:
                params[name] = float(text)
            except ValueError:
                raise UsageError(f"vrijednost parametra {name} nije broj: {text!r}") from None
    return params


def format_value(value: Any) -> str:
    """Kratak zapis vrijednosti polja: realni brojevi na 6 značajnih cifara."""
    if isinstance(value, bool):
        return "da" if value else "ne"
    if isinstance(value, float):
        return f"{value:.6g}"
    if isinstance(value, list):
        return "[" + ",".join(format_value(item) for item in value) + "]"
    return str(value)


def format_step(step: dict[str, Any]) -> str:
    """Jedan korak kao red teksta: [oznaka linije] tip polje=vrijednost …"""
    fields = " ".join(
        f"{key}={format_value(value)}" for key, value in step.items() if key not in ("type", "line")
    )
    return f"[{step['line']}] {step['type']} {fields}"


def run(args: argparse.Namespace) -> None:
    """Rješava instancu i ispisuje (korake,) rutu, dužinu i vrijeme."""
    info = ALGORITHMS[args.algo]
    params = parse_params(info, args.param)
    instance = make_instance(args)
    if info.cli_max_n is not None and instance.n > info.cli_max_n and not args.force:
        raise UsageError(
            f"{info.name} je tačan algoritam i za n = {instance.n} traži previše vremena ili "
            f"memorije; granica je n = {info.cli_max_n}. Dodaj --force da je preskočiš."
        )
    try:
        if args.trace:
            for step in info.steps(instance, detail="full", **params):
                print(format_step(step))
        started = time.perf_counter()
        tour = info.solve(instance, **params)
        elapsed = time.perf_counter() - started
    except (ValueError, TypeError) as error:
        raise UsageError(str(error)) from error
    print("ruta: " + " ".join(str(city) for city in tour.order))
    print(f"dužina: {tour.length:.6f}")
    print(f"vrijeme: {elapsed:.6f} s")


def main(argv: Sequence[str] | None = None) -> int:
    """Izlazni kod: 0 za uspjeh, 2 za grešku korisnika."""
    args = build_parser().parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    try:
        run(args)
    except UsageError as error:
        print(f"greška: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
