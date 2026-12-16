"""Ugovorni testovi: isti skup provjera za svaki algoritam iz registra."""

import inspect
import itertools
import json
import re
from typing import Any

import pytest

from tests.helpers import PSEUDOCODE_DIR, close, drain, optimal_length, pseudocode_labels
from tsp.core import Instance, canonical, random_instance, tour_length
from tsp.registry import ALGORITHMS, AlgorithmInfo

INSTANCES = [random_instance(n, seed) for n in (4, 5, 6, 7, 8) for seed in (1, 2, 3)]
LARGEST = [inst for inst in INSTANCES if inst.n == 8]
ZERO_DISTANCE = [
    Instance.from_points([(3, 3)] * 6),
    Instance.from_points([(0, 0), (0, 0), (1, 1), (1, 1), (2, 0)]),
]

# Najveći broj gradova po algoritmu na stranici (spec, odjeljak 5).
LIMIT_SIZES = {
    "brute_force": 10,
    "branch_and_bound": 14,
    "held_karp": 15,
    "ant_colony": 60,
    "simulated_annealing": 200,
    "two_opt": 200,
    "cheapest_insertion": 200,
    "nearest_neighbor": 200,
    "mst_approx": 200,
}

MINOR_TYPES = {"try", "consider", "subset", "reject", "prune", "accept"}
# Polja koraka `done` koja nisu brojači.
DONE_FIXED = {"type", "line", "work", "order", "length"}

each_algorithm = pytest.mark.parametrize("info", list(ALGORITHMS.values()), ids=lambda i: i.name)


def is_minor(info: AlgorithmInfo, step: dict[str, Any]) -> bool:
    if step["type"] == "extend":
        return info.name == "branch_and_bound"
    return step["type"] in MINOR_TYPES


def assert_valid(instance: Instance, order: tuple[int, ...], length: float) -> None:
    assert sorted(order) == list(range(instance.n))
    assert tuple(order) == canonical(order)
    assert close(length, tour_length(instance, order))


@each_algorithm
def test_valid_tour(info: AlgorithmInfo) -> None:
    for inst in INSTANCES:
        tour = info.solve(inst)
        assert_valid(inst, tour.order, tour.length)


@each_algorithm
def test_exact_matches_brute_force(info: AlgorithmInfo) -> None:
    if not info.exact:
        pytest.skip("algoritam nije tačan")
    for inst in INSTANCES:
        assert close(info.solve(inst).length, optimal_length(inst))


@each_algorithm
@pytest.mark.parametrize("detail", ["full", "summary"])
def test_steps_end_with_done_equal_to_solve(info: AlgorithmInfo, detail: str) -> None:
    for inst in INSTANCES:
        steps = drain(info.steps(inst, detail=detail))
        tour = info.solve(inst)
        done = steps[-1]
        assert done["type"] == "done"
        assert [s["type"] for s in steps].count("done") == 1
        assert tuple(done["order"]) == tour.order
        assert close(done["length"], tour.length)


@each_algorithm
def test_step_fields(info: AlgorithmInfo) -> None:
    for inst in INSTANCES:
        work = 0
        for step in info.steps(inst):
            assert isinstance(step["type"], str)
            assert isinstance(step["line"], str)
            assert isinstance(step["work"], int)
            assert step["work"] >= work
            work = step["work"]
            # Koraci su od JSON tipova: poslije kruga kroz JSON ostaju isti (nema torki).
            assert json.loads(json.dumps(step)) == step


@each_algorithm
def test_counters_present_in_every_step(info: AlgorithmInfo) -> None:
    for inst in INSTANCES:
        steps = drain(info.steps(inst))
        counters = set(steps[-1]) - DONE_FIXED
        previous = dict.fromkeys(counters, 0)
        for step in steps:
            for name in counters:
                assert step[name] >= previous[name]
                previous[name] = step[name]


@each_algorithm
def test_lines_exist_in_pseudocode(info: AlgorithmInfo) -> None:
    labels = pseudocode_labels(info.name)
    assert labels
    for inst in INSTANCES:
        for step in info.steps(inst):
            assert step["line"] in labels


@each_algorithm
def test_pseudocode_does_not_use_parameter_identifiers(info: AlgorithmInfo) -> None:
    """Pseudokod se čita bez koda: parametri su napisani riječima ili oznakama."""
    common = {"instance", "detail", "minor_budget", "key_budget"}
    names = [name for name in inspect.signature(info.steps).parameters if name not in common]
    text = (PSEUDOCODE_DIR / f"{info.name}.txt").read_text(encoding="utf-8")
    for name in names:
        assert not re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text), (
            f"{info.name}: u pseudokodu stoji ime parametra {name}"
        )


@each_algorithm
def test_summary_budgets(info: AlgorithmInfo) -> None:
    for inst in LARGEST:
        steps = drain(info.steps(inst, detail="summary", minor_budget=50, key_budget=20))
        body = steps[:-1]
        minor = sum(1 for s in body if is_minor(info, s))
        assert minor <= 50
        assert len(body) - minor <= 20


@each_algorithm
def test_default_budgets_at_limit_size(info: AlgorithmInfo) -> None:
    inst = random_instance(LIMIT_SIZES[info.name], 1)
    steps = drain(info.steps(inst, detail="summary"))
    body = steps[:-1]
    minor = sum(1 for s in body if is_minor(info, s))
    assert minor <= 40_000
    assert len(body) - minor <= 10_000
    # Izostavljeni koraci ne smiju promijeniti rezultat.
    tour = info.solve(inst)
    assert tuple(steps[-1]["order"]) == tour.order
    assert close(steps[-1]["length"], tour.length)


@each_algorithm
def test_cumulative_fields_match(info: AlgorithmInfo) -> None:
    for inst in INSTANCES:
        full = drain(info.steps(inst, detail="full"))[-1]
        summary = drain(info.steps(inst, detail="summary", minor_budget=5, key_budget=3))[-1]
        assert full == summary


@each_algorithm
def test_bad_detail_rejected(info: AlgorithmInfo) -> None:
    with pytest.raises(ValueError):
        info.steps(INSTANCES[0], detail="sve")


@each_algorithm
@pytest.mark.parametrize("n", [0, 1, 2, 3])
def test_small_n(info: AlgorithmInfo, n: int) -> None:
    inst = random_instance(n, 1)
    tour = info.solve(inst)
    assert tour.order == tuple(range(n))
    assert close(tour.length, tour_length(inst, range(n)))
    steps = drain(info.steps(inst))
    assert [s["type"] for s in steps] == ["done"]
    assert steps[0]["order"] == list(range(n))
    assert {"line", "work"} <= set(steps[0])


@each_algorithm
def test_zero_distance(info: AlgorithmInfo) -> None:
    for inst in ZERO_DISTANCE:
        tour = info.solve(inst)
        assert_valid(inst, tour.order, tour.length)
        done = drain(info.steps(inst))[-1]
        assert tuple(done["order"]) == tour.order
    assert info.solve(ZERO_DISTANCE[0]).order == (0, 1, 2, 3, 4, 5)


@each_algorithm
def test_seed_determinism(info: AlgorithmInfo) -> None:
    if not info.randomized:
        pytest.skip("algoritam nema slučajnost")
    for inst in LARGEST:
        for seed in (0, 7):
            first = info.solve(inst, seed=seed)
            assert info.solve(inst, seed=seed) == first
            done = drain(info.steps(inst, seed=seed))[-1]
            assert tuple(done["order"]) == first.order
            assert close(done["length"], first.length)


@each_algorithm
def test_generators_are_independent(info: AlgorithmInfo) -> None:
    a, b = INSTANCES[6], INSTANCES[10]
    expected_a = drain(info.steps(a))
    expected_b = drain(info.steps(b))
    gen_a, gen_b = info.steps(a), info.steps(b)
    got_a: list[dict[str, Any]] = []
    got_b: list[dict[str, Any]] = []
    for step_a, step_b in itertools.zip_longest(gen_a, gen_b):
        if step_a is not None:
            got_a.append(step_a)
        if step_b is not None:
            got_b.append(step_b)
    assert got_a == expected_a
    assert got_b == expected_b


@each_algorithm
def test_abandoned_generator(info: AlgorithmInfo) -> None:
    inst = INSTANCES[-1]
    gen = info.steps(inst)
    assert len(list(itertools.islice(gen, 3))) == 3
    gen.close()
    done = drain(info.steps(inst))[-1]
    tour = info.solve(inst)
    assert tuple(done["order"]) == tour.order
    assert close(done["length"], tour.length)
