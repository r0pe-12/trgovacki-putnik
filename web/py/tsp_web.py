"""Tanak sloj između stranice i paketa `tsp`.

Pozadinska nit (web/js/engine/worker.js) zove ove funkcije iz Pyodide-a. Svi
argumenti i rezultati su brojevi i tekst (JSON), da preko granice između
JavaScripta i Pythona ne idu proxy objekti.
"""

import inspect
import json
import time
from collections.abc import Callable, Iterator
from typing import Any

from tsp.core import Instance, random_instance
from tsp.registry import ALGORITHMS, AlgorithmInfo

# Argumenti koje `steps` prima od ovog sloja, a ne iz parametara algoritma.
_RESERVED = {"instance", "detail", "minor_budget", "key_budget"}


class _Run:
    """Jedno pokretanje: generator koraka i, po želji, drugi koji samo broji."""

    def __init__(self, steps: Iterator[dict[str, Any]], counter: Iterator[dict[str, Any]] | None):
        self.steps: Iterator[dict[str, Any]] | None = steps
        self.pending: str | None = None  # korak koji nije stao u prethodni paket
        self.pending_done = False
        self.counter = counter
        self.counted = 0
        self.total: dict[str, Any] | None = None  # rezultat brojanja kad se završi


_runs: dict[int, _Run] = {}


def _dumps(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), allow_nan=False)


def _info(algo: str) -> AlgorithmInfo:
    if algo not in ALGORITHMS:
        known = ", ".join(ALGORITHMS)
        raise ValueError(f"nepoznat algoritam {algo!r}; postoje: {known}")
    return ALGORITHMS[algo]


def _instance(points_json: str, metric: str) -> Instance:
    points = json.loads(points_json)
    if not isinstance(points, list):
        # Ugovor sa stranicom: svaka greška ulaza je ValueError.
        raise ValueError("tačke moraju biti niz parova koordinata")  # noqa: TRY004
    return Instance.from_points(points, metric)  # type: ignore[arg-type]


def _params(algo: str, function: Callable[..., Any], params_json: str) -> dict[str, Any]:
    params = json.loads(params_json)
    if not isinstance(params, dict):
        raise ValueError("parametri moraju biti rječnik")  # noqa: TRY004
    allowed = [name for name in inspect.signature(function).parameters if name not in _RESERVED]
    for name in params:
        if name not in allowed:
            known = ", ".join(allowed) if allowed else "nema ih"
            raise ValueError(
                f"nepoznat parametar {name!r} za algoritam {algo}; dozvoljeni su: {known}"
            )
    return params


def _call(function: Callable[..., Any], *args: Any, **params: Any) -> Any:
    try:
        return function(*args, **params)
    except TypeError as error:
        raise ValueError(f"neispravan parametar: {error}") from error


def start(
    run_id: int,
    algo: str,
    points_json: str,
    metric: str,
    detail: str,
    params_json: str,
    minor_budget: int,
    key_budget: int,
    count: bool,
) -> str:
    """Otvara pokretanje `run_id` i vraća broj gradova."""
    info = _info(algo)
    instance = _instance(points_json, metric)
    params = _params(algo, info.steps, params_json)
    args = (instance, detail, int(minor_budget), int(key_budget))
    steps = _call(info.steps, *args, **params)
    counter = _call(info.steps, *args, **params) if count else None
    _runs[run_id] = _Run(steps, counter)
    return _dumps({"n": instance.n})


def _get(run_id: int) -> _Run:
    run = _runs.get(run_id)
    if run is None:
        raise ValueError("nepoznato pokretanje")
    return run


def _forget_if_finished(run_id: int, run: _Run) -> None:
    counting = run.counter is not None and run.total is None
    if run.steps is None and not counting:
        _runs.pop(run_id, None)


def next_batch(run_id: int, max_steps: int, max_bytes: int) -> str:
    """Sljedeći paket koraka: najviše `max_steps` i oko `max_bytes` znakova, bar jedan korak."""
    run = _get(run_id)
    if run.steps is None:
        raise ValueError("nepoznato pokretanje")
    parts: list[str] = []
    size = len('{"steps":[],"done":false}')
    done = False
    limit = max(1, int(max_steps))
    while len(parts) < limit:
        if run.pending is not None:
            text, is_done = run.pending, run.pending_done
            run.pending = None
        else:
            step = next(run.steps, None)
            if step is None:  # generator bez `done`; ne bi smjelo da se desi
                done = True
                break
            text, is_done = _dumps(step), step.get("type") == "done"
        if parts and size + len(text) + 1 > max_bytes:
            run.pending, run.pending_done = text, is_done
            break
        parts.append(text)
        size += len(text) + 1
        if is_done:
            done = True
            break
    if done:
        run.steps = None
        _forget_if_finished(run_id, run)
    return '{"steps":[' + ",".join(parts) + '],"done":' + ("true" if done else "false") + "}"


def count_slice(run_id: int, budget_ms: float) -> str:
    """Broji korake najviše `budget_ms`; kad završi, vraća broj koraka i ukupan rad."""
    run = _get(run_id)
    if run.counter is None:
        raise ValueError("pokretanje je otvoreno bez brojanja")
    if run.total is None:
        deadline = time.perf_counter() + budget_ms / 1000.0
        last: dict[str, Any] | None = None
        for step in run.counter:
            run.counted += 1
            last = step
            # Sat se čita na svakih 64 koraka da brojanje ne uspori.
            due = run.counted % 64 == 0 and time.perf_counter() >= deadline
            if due and step.get("type") != "done":
                return '{"finished":false}'
        work = last.get("work", 0) if last is not None else 0
        run.total = {"finished": True, "steps": run.counted, "work": work}
        _forget_if_finished(run_id, run)
    return _dumps(run.total)


def cancel(run_id: int) -> None:
    """Zatvara pokretanje; nepoznato pokretanje se ćutke preskače."""
    _runs.pop(run_id, None)


def solve(algo: str, points_json: str, metric: str, params_json: str, min_total_ms: float) -> str:
    """Rješava instancu; ponavlja dok zbir vremena ne pređe `min_total_ms` (0: jednom)."""
    info = _info(algo)
    instance = _instance(points_json, metric)
    params = _params(algo, info.solve, params_json)
    runs = 0
    total = 0.0
    while True:
        begin = time.perf_counter()
        tour = _call(info.solve, instance, **params)
        total += (time.perf_counter() - begin) * 1000.0
        runs += 1
        if total >= min_total_ms:
            break
    return _dumps(
        {"order": list(tour.order), "length": tour.length, "ms": total / runs, "runs": runs}
    )


def random_points(n: int, seed: int) -> str:
    """Tačke iz `core.random_instance`, iste kao u mjerenjima iz komandne linije."""
    return _dumps([list(point) for point in random_instance(int(n), int(seed)).points])
