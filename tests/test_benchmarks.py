"""Testovi mjerenja: TSPLIB podaci, kratko mjerenje i slike."""

import pytest

from benchmarks import fetch_tsplib
from tsp import tsplib
from tsp.core import tour_length


@pytest.mark.parametrize("name", fetch_tsplib.WITH_OPT_TOUR)
def test_published_opt_tour_length(name: str) -> None:
    if not (fetch_tsplib.instance_path(name).exists() and fetch_tsplib.tour_path(name).exists()):
        pytest.skip("TSPLIB fajlovi nisu preuzeti (python -m benchmarks.fetch_tsplib)")
    instance = tsplib.load(fetch_tsplib.instance_path(name))
    order = tsplib.load_tour(fetch_tsplib.tour_path(name))
    assert len(order) == instance.n
    assert tour_length(instance, order) == fetch_tsplib.OPTIMA[name]


def test_berlin52_opt_tour() -> None:
    if not fetch_tsplib.tour_path("berlin52").exists():
        pytest.skip("TSPLIB fajlovi nisu preuzeti (python -m benchmarks.fetch_tsplib)")
    instance = tsplib.load(fetch_tsplib.instance_path("berlin52"))
    assert tour_length(instance, tsplib.load_tour(fetch_tsplib.tour_path("berlin52"))) == 7542
