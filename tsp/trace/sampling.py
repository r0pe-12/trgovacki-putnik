"""Uzorkovanje koraka u sažetom režimu: određeno samo ulazom, bez slučajnosti."""


class Sampler:
    """Odlučuje koji se koraci javljaju, tako da ih ne bude više od budžeta.

    Kad je ukupan broj koraka poznat, javlja se svaki k-ti, k = ⌈ukupno / budžet⌉.
    Kad nije poznat, javlja se svaki korak dok se ne potroši polovina budžeta, a
    zatim se razmak udvostručuje svaki put kad se potroši polovina preostalog budžeta.
    """

    def __init__(self, budget: int, total: int | None = None) -> None:
        self._remaining = max(0, budget)
        self._adaptive = total is None
        self._stride = 1
        if total is not None and budget > 0:
            self._stride = max(1, -(-total // budget))
        # Koliko poziva još treba preskočiti prije sljedećeg javljanja.
        self._skip = 0
        # Koliko javljanja je ostalo do sljedećeg udvostručavanja razmaka.
        self._phase_left = max(1, self._remaining // 2)

    def take(self) -> bool:
        """Poziva se jednom po koraku; True znači „javi ovaj korak”."""
        if self._remaining == 0:
            return False
        if self._skip > 0:
            self._skip -= 1
            return False
        self._remaining -= 1
        if self._adaptive:
            self._phase_left -= 1
            if self._phase_left == 0:
                self._stride *= 2
                self._phase_left = max(1, self._remaining // 2)
        self._skip = self._stride - 1
        return True


def check_detail(detail: str) -> bool:
    """Provjerava nivo detalja; vraća True za puni režim."""
    if detail not in ("full", "summary"):
        raise ValueError(f"detail mora biti 'full' ili 'summary', a zadato je {detail!r}")
    return detail == "full"
