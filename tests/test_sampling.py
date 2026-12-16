"""Testovi uzorkovanja koraka."""

from tsp.trace.sampling import Sampler


def test_known_total_stride() -> None:
    sampler = Sampler(10, total=95)
    taken = [call for call in range(1, 96) if sampler.take()]
    assert taken == list(range(1, 92, 10))


def test_known_total_under_budget() -> None:
    sampler = Sampler(10, total=7)
    assert [sampler.take() for _ in range(7)] == [True] * 7


def test_known_total_never_exceeds_budget() -> None:
    # Ukupan broj je potcijenjen: budžet i dalje važi.
    sampler = Sampler(10, total=20)
    assert sum(sampler.take() for _ in range(1000)) == 10


def test_adaptive_never_exceeds_budget() -> None:
    sampler = Sampler(64)
    count = sum(sampler.take() for _ in range(1_000_000))
    assert 32 <= count <= 64


def test_adaptive_first_half_dense() -> None:
    sampler = Sampler(64)
    assert all(sampler.take() for _ in range(32))
    assert not sampler.take()


def test_zero_budget() -> None:
    assert not any(Sampler(0).take() for _ in range(10))
    assert not any(Sampler(0, total=5).take() for _ in range(10))


def test_deterministic() -> None:
    a, b = Sampler(16), Sampler(16)
    assert [a.take() for _ in range(500)] == [b.take() for _ in range(500)]
    c, d = Sampler(16, total=300), Sampler(16, total=300)
    assert [c.take() for _ in range(300)] == [d.take() for _ in range(300)]
