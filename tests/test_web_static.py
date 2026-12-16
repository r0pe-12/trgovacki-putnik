"""Statičke provjere stranice: fontovi, bez spoljnih resursa, putanje, licence."""

import re
from pathlib import Path

import pytest
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
FONTS = WEB / "fonts"

REQUIRED = "čćšđžČĆŠĐŽ0123456789–·×−"
MONO_EXTRA = "←≤≥≠∪∞Δε…"


def font_files() -> list[Path]:
    return sorted(p for p in FONTS.glob("*") if p.suffix in {".woff2", ".ttf", ".otf"})


def own_files(*suffixes: str) -> list[Path]:
    """Naši fajlovi stranice: sve u web/ osim tuđeg koda u web/vendor/."""
    return sorted(
        p
        for p in WEB.rglob("*")
        if p.is_file() and p.suffix in suffixes and "vendor" not in p.relative_to(WEB).parts
    )


def test_fonts_cover_our_letters():
    files = font_files()
    assert len(files) >= 8, "očekuju se dva Fraunces fajla i po tri za Plex Sans i Plex Mono"
    readme = (FONTS / "README.md").read_text(encoding="utf-8")
    for path in files:
        cmap = TTFont(path).getBestCmap()
        missing = [ch for ch in REQUIRED if ord(ch) not in cmap]
        assert not missing, f"{path.name}: nedostaju {missing}"
        if "Mono" in path.name:
            for ch in MONO_EXTRA:
                if ord(ch) not in cmap:
                    assert f"`{ch}`" in readme, (
                        f"{path.name}: nedostaje {ch}, a nije naveden u web/fonts/README.md"
                    )


# Dozvoljeno: href elementa <a>, komentari i imenski prostor W3C-a.
_A_HREF = re.compile(r"<a\b[^>]*?\bhref\s*=\s*([\"'])https?://[^\"']*\1", re.IGNORECASE | re.DOTALL)
_HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)
_LINE_COMMENT = re.compile(r"(?m)(?<![:\"'`\w])//[^\n]*")
_W3 = "http://www.w3.org/"


def strip_allowed(path: Path, text: str) -> str:
    if path.suffix == ".html":
        text = _HTML_COMMENT.sub("", text)
        text = _A_HREF.sub("<a>", text)
    text = _BLOCK_COMMENT.sub("", text)
    if path.suffix in {".js", ".html"}:
        text = _LINE_COMMENT.sub("", text)
    return text.replace(_W3, "")


def test_no_external_resources():
    files = own_files(".html", ".css", ".js")
    assert files, "nema fajlova stranice"
    for path in files:
        if path == WEB / "js" / "config.js":
            continue
        text = strip_allowed(path, path.read_text(encoding="utf-8"))
        rel = path.relative_to(ROOT)
        for needle in ("http://", "https://", "@import url(http", 'src="//', "src='//"):
            assert needle not in text, f"{rel}: spoljna adresa ({needle})"


_HTML_REF = re.compile(r"\b(?:src|href)\s*=\s*([\"'])(.*?)\1", re.IGNORECASE | re.DOTALL)
_CSS_URL = re.compile(r"url\(\s*([\"']?)(.*?)\1\s*\)")


def local_refs(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".html":
        refs = [m.group(2) for m in _HTML_REF.finditer(_HTML_COMMENT.sub("", text))]
    else:
        refs = [m.group(2) for m in _CSS_URL.finditer(_BLOCK_COMMENT.sub("", text))]
    return [
        r for r in refs if r and not r.startswith(("#", "http://", "https://", "data:", "mailto:"))
    ]


@pytest.mark.parametrize(
    "path",
    [WEB / "index.html", *sorted((WEB / "css").glob("*.css"))],
    ids=lambda p: p.name,
)
def test_referenced_files_exist(path: Path):
    assert path.exists(), f"nedostaje {path.relative_to(ROOT)}"
    for ref in local_refs(path):
        target = (path.parent / ref.split("#")[0].split("?")[0]).resolve()
        assert target.exists(), f"{path.relative_to(ROOT)}: {ref} ne postoji"


def test_vendor_has_licenses():
    for path in (
        WEB / "vendor" / "pyodide" / "LICENSE",
        WEB / "vendor" / "gsap" / "README.md",
        FONTS / "LICENSE-Fraunces.txt",
        FONTS / "LICENSE-IBM-Plex.txt",
    ):
        assert path.exists(), f"nedostaje {path.relative_to(ROOT)}"
        assert path.read_text(encoding="utf-8").strip(), f"{path.relative_to(ROOT)} je prazan"
