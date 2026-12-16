"""Pravi u README tabelu „Svrha i primjena” iz web/data/primjene.json.

Pokretanje:
    uv run python tools/build_primjene.py          # upisuje tabelu u README.md
    uv run python tools/build_primjene.py --check  # 0 ako je README aktuelan, inače 1

Piše samo između oznaka <!-- primjene:start --> i <!-- primjene:end -->.
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRIMJENE = ROOT / "web" / "data" / "primjene.json"
REGISTRY = ROOT / "web" / "data" / "registry.json"
README = ROOT / "README.md"
START = "<!-- primjene:start -->"
END = "<!-- primjene:end -->"


def cell(text: str) -> str:
    return text.replace("|", "\\|").replace("\n", " ")


def refs(numbers: dict[str, int], ids: list[str]) -> str:
    return "".join(f"[{numbers[i]}]" for i in sorted(ids, key=numbers.__getitem__))


def source_line(source: dict) -> str:
    parts = [source["authors"], f"„{source['title']}”", source["published"]]
    # Izdanje se ponekad završava datumom sa tačkom; na kraju ostaje tačno jedna.
    text = ", ".join(p for p in parts if p).rstrip(".") + "."
    if source.get("url"):
        text += f" <{source['url']}>"
    day, month, year = source["accessed"][8:10], source["accessed"][5:7], source["accessed"][:4]
    return f"{text} (pročitano {int(day)}. {int(month)}. {year}.)"


def build_block(content: dict, registry: dict) -> str:
    numbers = {s["id"]: i for i, s in enumerate(content["sources"], start=1)}
    structures = {s["id"]: s["name"] for s in content["structures"]}
    lines = [
        START,
        "<!-- Pravi tools/build_primjene.py iz web/data/primjene.json; ne mijenjati ručno. -->",
        "",
        "| Algoritam | Struktura podataka | Svrha | Primjena |",
        "|---|---|---|---|",
    ]
    for algo in registry["algorithms"]:
        entry = content["algorithms"][algo["name"]]
        names = ", ".join(structures[s].lower() for s in entry["structures"])
        use = f"{entry['use']} {refs(numbers, entry['sources'])}"
        lines.append(
            f"| {cell(algo['title'])} | {cell(names)} | {cell(entry['purpose'])} | {cell(use)} |"
        )
    lines += ["", "Izvori:", ""]
    lines += [f"{numbers[s['id']]}. {source_line(s)}" for s in content["sources"]]
    lines += ["", END]
    return "\n".join(lines)


def replace_block(readme: str, block: str) -> str:
    start, end = readme.find(START), readme.find(END)
    if start < 0 or end < start:
        raise SystemExit(f"README.md nema oznake {START} i {END}")
    return readme[:start] + block + readme[end + len(END) :]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--check", action="store_true", help="samo provjeri da li je README aktuelan"
    )
    args = parser.parse_args()

    content = json.loads(PRIMJENE.read_text(encoding="utf-8"))
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    readme = README.read_text(encoding="utf-8")
    updated = replace_block(readme, build_block(content, registry))
    if args.check:
        if updated != readme:
            print(
                "README.md: tabela „Svrha i primjena” nije aktuelna; pokreni tools/build_primjene.py"
            )
            return 1
        return 0
    if updated != readme:
        README.write_text(updated, encoding="utf-8")
        print("README.md: tabela „Svrha i primjena” je upisana")
    return 0


if __name__ == "__main__":
    sys.exit(main())
