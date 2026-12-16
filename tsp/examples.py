"""Školski primjer: pet gradova na kojima se algoritmi prate ručno.

Tačke su izabrane tako da ruta najbližeg susjeda iz grada A (A, B, E, C, D, dužina
oko 25,47) nije optimalna, a jedna 2-opt zamjena je pretvara u optimalnu rutu
(A, C, E, B, D, dužina oko 20,58).
"""

from tsp.core import Instance

SCHOOL_NAMES: tuple[str, ...] = ("A", "B", "C", "D", "E")

SCHOOL: Instance = Instance.from_points([(1, 2), (2, 5), (4, 0), (0, 8), (5, 4)], "euclid")
