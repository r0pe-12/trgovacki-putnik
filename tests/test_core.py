"""Testovi zajedničkih tipova i pomoćnih funkcija."""

import math
import random

import pytest

from tsp.core import (
    Instance,
    canonical,
    random_instance,
    shuffled,
    tour_length,
    trivial_tour,
)


def close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)


def test_euclid_matrix() -> None:
    inst = Instance.from_points([(0, 0), (3, 4)])
    assert inst.dist[0][1] == 5.0
    assert inst.dist[1][0] == 5.0
    assert inst.dist[0][0] == 0.0
    assert inst.dist[1][1] == 0.0
    assert inst.n == 2
    assert inst.metric == "euclid"


def test_euc2d_rounding() -> None:
    assert Instance.from_points([(0, 0), (1, 1)], "euc2d").dist[0][1] == 1.0
    assert Instance.from_points([(0, 0), (0, 2.5)], "euc2d").dist[0][1] == 3.0


def test_haversine_known() -> None:
    inst = Instance.from_points([(42.4304, 19.2594), (42.7731, 18.9445)], "haversine")
    assert 45 < inst.dist[0][1] < 47


def test_haversine_same_and_antipodal() -> None:
    same = Instance.from_points([(42.0, 19.0), (42.0, 19.0)], "haversine")
    assert same.dist[0][1] == 0.0
    anti = Instance.from_points([(0, 0), (0, 180)], "haversine")
    assert math.isclose(anti.dist[0][1], math.pi * 6371.0088, rel_tol=1e-9)
    poles = Instance.from_points([(90, 0), (-90, 0)], "haversine")
    assert math.isclose(poles.dist[0][1], math.pi * 6371.0088, rel_tol=1e-9)


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf])
def test_from_points_rejects_nan_inf(bad: float) -> None:
    with pytest.raises(ValueError):
        Instance.from_points([(0, 0), (bad, 1)])
    with pytest.raises(ValueError):
        Instance.from_points([(0, 0), (1, bad)])


def test_from_points_rejects_unknown_metric() -> None:
    with pytest.raises(ValueError):
        Instance.from_points([(0, 0), (1, 1)], "manhattan")  # type: ignore[arg-type]


def test_canonical() -> None:
    assert canonical([2, 0, 3, 1]) == (0, 2, 1, 3)
    assert canonical([1, 0]) == (0, 1)
    assert canonical([]) == ()
    assert canonical([0]) == (0,)
    rng = random.Random(7)
    for n in range(3, 9):
        for _ in range(20):
            order = canonical(shuffled(list(range(n)), rng))
            assert order[0] == 0
            assert order[1] < order[-1]
            assert sorted(order) == list(range(n))


def test_canonical_same_for_rotations_and_mirror() -> None:
    base = [0, 3, 1, 4, 2]
    expected = canonical(base)
    for k in range(5):
        rotated = base[k:] + base[:k]
        assert canonical(rotated) == expected
        assert canonical(rotated[::-1]) == expected


def test_tour_length_small() -> None:
    assert tour_length(Instance.from_points([]), []) == 0
    assert tour_length(Instance.from_points([(1, 1)]), [0]) == 0
    two = Instance.from_points([(0, 0), (3, 4)])
    assert tour_length(two, [0, 1]) == 10.0


def test_tour_length_square() -> None:
    inst = Instance.from_points([(0, 0), (1, 0), (1, 1), (0, 1)])
    assert close(tour_length(inst, [0, 1, 2, 3]), 4.0)
    assert close(tour_length(inst, [0, 2, 1, 3]), 2 + 2 * math.sqrt(2))


def test_trivial_tour() -> None:
    for n in range(4):
        inst = random_instance(n, 1)
        tour = trivial_tour(inst)
        assert tour is not None
        assert tour.order == tuple(range(n))
        assert close(tour.length, tour_length(inst, range(n)))
    same = Instance.from_points([(2, 2)] * 6)
    tour = trivial_tour(same)
    assert tour is not None
    assert tour.order == (0, 1, 2, 3, 4, 5)
    assert tour.length == 0.0
    assert same.is_degenerate
    four = Instance.from_points([(0, 0), (1, 0), (1, 1), (0, 1)])
    assert trivial_tour(four) is None
    assert not four.is_degenerate


def test_mean_edge() -> None:
    inst = Instance.from_points([(0, 0), (3, 4), (0, 4)])
    assert close(inst.mean_edge, 4.0)
    assert Instance.from_points([]).mean_edge == 0.0
    assert Instance.from_points([(1, 1)]).mean_edge == 0.0


def test_random_instance_deterministic() -> None:
    a = random_instance(10, 42)
    b = random_instance(10, 42)
    c = random_instance(10, 43)
    assert a.points == b.points
    assert a.points != c.points
    assert a.n == 10
    assert all(0 <= x < 1 and 0 <= y < 1 for x, y in a.points)


def test_shuffled_is_permutation_and_deterministic() -> None:
    items = list(range(20))
    a = shuffled(items, random.Random(3))
    b = shuffled(items, random.Random(3))
    assert a == b
    assert sorted(a) == items
    assert items == list(range(20))
    assert a != items
