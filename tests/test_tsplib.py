"""Testovi čitača TSPLIB fajlova."""

from pathlib import Path

import pytest

from tsp import tsplib

DATA = Path(__file__).parent / "data"


def test_load_tiny() -> None:
    inst = tsplib.load(DATA / "tiny.tsp")
    assert inst.n == 5
    assert inst.metric == "euc2d"
    assert inst.dist[0][1] == 5.0
    # hypot(1.5, 2.5) ≈ 2,92 se po TSPLIB pravilu zaokružuje na 3.
    assert inst.dist[0][4] == 3.0


def test_load_tour_zero_based() -> None:
    assert tsplib.load_tour(DATA / "tiny.opt.tour") == [0, 4, 1, 2, 3]


def test_unsupported_type_rejected() -> None:
    with pytest.raises(ValueError) as error:
        tsplib.load(DATA / "unsupported.tsp")
    assert "GEO" in str(error.value)
    assert "EUC_2D" in str(error.value)


def test_missing_file() -> None:
    with pytest.raises(FileNotFoundError):
        tsplib.load(DATA / "nema.tsp")
    with pytest.raises(FileNotFoundError):
        tsplib.load_tour(DATA / "nema.tour")


def test_dimension_mismatch_rejected(tmp_path: Path) -> None:
    text = (DATA / "tiny.tsp").read_text(encoding="utf-8").replace("5 1.5 2.5\n", "")
    path = tmp_path / "short.tsp"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(ValueError):
        tsplib.load(path)


def test_tour_must_be_permutation(tmp_path: Path) -> None:
    path = tmp_path / "bad.tour"
    path.write_text("TYPE : TOUR\nTOUR_SECTION\n1 2 2\n-1\nEOF\n", encoding="utf-8")
    with pytest.raises(ValueError):
        tsplib.load_tour(path)
