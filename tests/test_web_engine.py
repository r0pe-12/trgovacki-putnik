"""Testovi Python sloja koji stranica zove iz Pyodide-a."""

import json
import math
from typing import Any

import pytest
import tsp_web

from tsp.core import Instance, random_instance
from tsp.examples import SCHOOL
from tsp.registry import ALGORITHMS

MAX_BYTES = 262144
_ids = iter(range(1, 1_000_000))


def _fail(constant: str) -> None:
    raise AssertionError(f"JSON sadrži {constant}")


def loads(text: str) -> Any:
    return json.loads(text, parse_constant=_fail)


def points_json(instance: Instance) -> str:
    return json.dumps([list(point) for point in instance.points])


def start(
    algo: str,
    instance: Instance,
    detail: str = "full",
    params: dict[str, Any] | None = None,
    minor: int = 40_000,
    key: int = 10_000,
    count: bool = False,
) -> int:
    run = next(_ids)
    reply = loads(
        tsp_web.start(
            run,
            algo,
            points_json(instance),
            instance.metric,
            detail,
            json.dumps(params or {}),
            minor,
            key,
            count,
        )
    )
    assert reply == {"n": instance.n}
    return run


def batches(run: int, max_steps: int = 50, max_bytes: int = MAX_BYTES) -> list[tuple[str, Any]]:
    out = []
    while True:
        text = tsp_web.next_batch(run, max_steps, max_bytes)
        batch = loads(text)
        out.append((text, batch))
        if batch["done"]:
            return out


def drain(run: int, max_steps: int = 50) -> list[dict[str, Any]]:
    return [step for _, batch in batches(run, max_steps) for step in batch["steps"]]


def roundtrip(steps: Any) -> list[dict[str, Any]]:
    return json.loads(json.dumps(list(steps)))


@pytest.mark.parametrize("algo", list(ALGORITHMS))
def test_drain_matches_package(algo: str) -> None:
    steps = drain(start(algo, SCHOOL))
    assert steps == roundtrip(ALGORITHMS[algo].steps(SCHOOL, "full"))
    assert steps[-1]["type"] == "done"


def test_batch_respects_max_steps() -> None:
    run = start("two_opt", random_instance(12, 1))
    all_batches = batches(run, max_steps=7)
    assert len(all_batches) > 1
    assert all(len(batch["steps"]) <= 7 for _, batch in all_batches)


def test_batch_respects_max_bytes() -> None:
    run = start("ant_colony", random_instance(30, 1))
    all_batches = batches(run, max_steps=500, max_bytes=20_000)
    assert len(all_batches) > 1
    for text, batch in all_batches:
        assert batch["steps"]
        one_iteration = len(batch["steps"]) == 1 and batch["steps"][0]["type"] == "iteration"
        assert one_iteration or len(text) < 20_000


def test_done_removes_run() -> None:
    run = start("nearest_neighbor", SCHOOL)
    drain(run)
    with pytest.raises(ValueError, match="nepoznato pokretanje"):
        tsp_web.next_batch(run, 50, MAX_BYTES)


def test_cancel() -> None:
    run = start("two_opt", SCHOOL)
    tsp_web.cancel(run)
    with pytest.raises(ValueError, match="nepoznato pokretanje"):
        tsp_web.next_batch(run, 50, MAX_BYTES)
    tsp_web.cancel(run)
    tsp_web.cancel(-5)


def test_count_slice_totals() -> None:
    run = start("two_opt", random_instance(40, 1), count=True)
    slices = 0
    while True:
        reply = loads(tsp_web.count_slice(run, 5.0))
        slices += 1
        if reply["finished"]:
            break
        assert reply == {"finished": False}
        assert slices < 100_000
    steps = drain(run, 500)
    assert reply["steps"] == len(steps)
    assert reply["work"] == steps[-1]["work"]

    plain = start("two_opt", SCHOOL, count=False)
    with pytest.raises(ValueError):
        tsp_web.count_slice(plain, 5.0)


def test_interleaved_runs_independent() -> None:
    instance = random_instance(8, 2)
    expected_a = drain(start("two_opt", instance))
    expected_b = drain(start("held_karp", instance))
    a, b = start("two_opt", instance), start("held_karp", instance)
    got: dict[int, list[dict[str, Any]]] = {a: [], b: []}
    open_runs = [a, b]
    while open_runs:
        for run in list(open_runs):
            batch = loads(tsp_web.next_batch(run, 5, MAX_BYTES))
            got[run].extend(batch["steps"])
            if batch["done"]:
                open_runs.remove(run)
    assert got[a] == expected_a
    assert got[b] == expected_b


def test_budgets_forwarded() -> None:
    run = start("two_opt", random_instance(9, 1), detail="summary", minor=10, key=10)
    steps = drain(run)
    assert steps[-1]["type"] == "done"
    assert len(steps) - 1 <= 20


def test_solve_matches_package() -> None:
    instance = random_instance(9, 1)
    for algo, info in ALGORITHMS.items():
        reply = loads(tsp_web.solve(algo, points_json(instance), "euclid", "{}", 0))
        tour = info.solve(instance)
        assert reply["runs"] == 1
        assert reply["order"] == list(tour.order)
        assert math.isclose(reply["length"], tour.length)
    reply = loads(tsp_web.solve("two_opt", points_json(instance), "euclid", "{}", 20))
    assert reply["runs"] >= 1
    assert reply["ms"] > 0


def test_solve_forwards_params() -> None:
    instance = random_instance(9, 1)
    reply = loads(
        tsp_web.solve("nearest_neighbor", points_json(instance), "euclid", '{"start": 3}', 0)
    )
    assert reply["order"] == list(ALGORITHMS["nearest_neighbor"].solve(instance, start=3).order)


def test_errors() -> None:
    pts = points_json(SCHOOL)
    with pytest.raises(ValueError, match="nepoznat algoritam"):
        tsp_web.start(next(_ids), "nema", pts, "euclid", "full", "{}", 10, 10, False)
    with pytest.raises(ValueError):
        tsp_web.start(next(_ids), "two_opt", pts, "manhattan", "full", "{}", 10, 10, False)
    with pytest.raises(ValueError):
        tsp_web.start(
            next(_ids),
            "simulated_annealing",
            pts,
            "euclid",
            "full",
            '{"cooling": 2}',
            10,
            10,
            False,
        )
    with pytest.raises(ValueError, match="brzina"):
        tsp_web.start(next(_ids), "two_opt", pts, "euclid", "full", '{"brzina": 1}', 10, 10, False)
    with pytest.raises(ValueError, match="brzina"):
        tsp_web.solve("two_opt", pts, "euclid", '{"brzina": 1}', 0)
    with pytest.raises(ValueError, match="nepoznat algoritam"):
        tsp_web.solve("nema", pts, "euclid", "{}", 0)


def test_failed_start_leaves_no_run() -> None:
    run = next(_ids)
    with pytest.raises(ValueError):
        tsp_web.start(run, "two_opt", points_json(SCHOOL), "euclid", "full", '{"x": 1}', 10, 10, 1)
    with pytest.raises(ValueError, match="nepoznato pokretanje"):
        tsp_web.next_batch(run, 50, MAX_BYTES)


@pytest.mark.parametrize("algo", list(ALGORITHMS))
def test_json_is_strict(algo: str) -> None:
    run = start(algo, random_instance(7, 3))
    for text, _ in batches(run):
        loads(text)


def test_haversine() -> None:
    cities = Instance.from_points(
        [(42.44, 19.26), (42.78, 18.95), (42.09, 19.09), (43.15, 19.12), (42.43, 18.77)],
        "haversine",
    )
    steps = drain(start("nearest_neighbor", cities))
    tour = ALGORITHMS["nearest_neighbor"].solve(cities)
    assert steps[-1]["type"] == "done"
    assert math.isclose(steps[-1]["length"], tour.length)
    assert steps[-1]["length"] > 100


def test_random_points() -> None:
    assert loads(tsp_web.random_points(5, 1)) == [list(p) for p in random_instance(5, 1).points]
