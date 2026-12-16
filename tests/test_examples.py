"""Testovi školskog primjera."""

from tests.helpers import close, drain, optimal_length
from tsp.algorithms import nearest_neighbor, two_opt
from tsp.examples import SCHOOL, SCHOOL_NAMES
from tsp.trace import two_opt as two_opt_trace


def test_school_example_shape() -> None:
    assert SCHOOL.n == 5
    assert SCHOOL.metric == "euclid"
    assert SCHOOL_NAMES == ("A", "B", "C", "D", "E")
    for x, y in SCHOOL.points:
        assert x == int(x) and y == int(y)
        assert 0 <= x <= 10 and 0 <= y <= 10


def test_school_example_properties() -> None:
    optimum = optimal_length(SCHOOL)
    # Najbliži susjed iz grada 0 je strogo lošiji od optimuma.
    assert nearest_neighbor.solve(SCHOOL).length > optimum + 1e-6
    # 2-opt nad tom rutom napravi tačno jednu zamjenu i dostigne optimum.
    done = drain(two_opt_trace.steps(SCHOOL))[-1]
    assert done["swaps"] == 1
    assert close(done["length"], optimum)
    assert close(two_opt.solve(SCHOOL).length, optimum)
