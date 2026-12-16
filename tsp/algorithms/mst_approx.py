"""MST 2-aproksimacija: Primovo stablo, zatim preorder obilazak. Složenost O(n²).

Prim radi nad nizovima ključeva i roditelja, bez hrpe: u potpunom grafu je to
O(n²), što je bolje od O(n² log n) sa hrpom.
"""

from tsp.core import Instance, Tour, make_tour, trivial_tour


def prim_parents(instance: Instance) -> list[int]:
    """Roditelj svakog grada u minimalnom razapinjućem stablu sa korijenom 0."""
    n = instance.n
    dist = instance.dist
    in_tree = [False] * n
    in_tree[0] = True
    parent = [0] * n
    key = list(dist[0])
    for _ in range(n - 1):
        best = -1
        # Strogo poređenje i rastući indeks: izjednačenje dobija manji indeks.
        for city in range(n):
            if not in_tree[city] and (best < 0 or key[city] < key[best]):
                best = city
        in_tree[best] = True
        row = dist[best]
        for city in range(n):
            if not in_tree[city] and row[city] < key[city]:
                key[city] = row[city]
                parent[city] = best
    return parent


def tree_children(parent: list[int]) -> list[list[int]]:
    """Lista susjedstva stabla: djeca svakog grada po rastućem indeksu."""
    children: list[list[int]] = [[] for _ in parent]
    for city in range(1, len(parent)):
        children[parent[city]].append(city)
    return children


def preorder(children: list[list[int]]) -> list[int]:
    """Preorder obilazak stabla iz grada 0."""
    order: list[int] = []
    stack = [0]
    while stack:
        city = stack.pop()
        order.append(city)
        # Obrnuto na stek, da se djeca skidaju po rastućem indeksu.
        stack.extend(reversed(children[city]))
    return order


def solve(instance: Instance) -> Tour:
    """Ruta dobijena preorder obilaskom minimalnog razapinjućeg stabla."""
    trivial = trivial_tour(instance)
    if trivial is not None:
        return trivial
    return make_tour(instance, preorder(tree_children(prim_parents(instance))))
