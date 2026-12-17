"""Statičke provjere stranice: fontovi, bez spoljnih resursa, putanje, licence."""

import json
import re
import subprocess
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


def test_root_redirect():
    text = (ROOT / "index.html").read_text(encoding="utf-8")
    assert '<meta http-equiv="refresh" content="0; url=web/">' in text
    assert re.search(r'<a\b[^>]*\bhref="web/"', text), "nema veze na web/"


def test_every_algorithm_has_module_and_pseudocode():
    registry = json.loads((WEB / "data" / "registry.json").read_text(encoding="utf-8"))
    names = [a["name"] for a in registry["algorithms"]]
    assert len(names) == 9
    for name in names:
        assert (WEB / "js" / "render" / "algos" / f"{name}.js").exists(), f"nema modula za {name}"
        assert (ROOT / "pseudocode" / f"{name}.txt").exists(), f"nema pseudokoda za {name}"


def test_repo_files_tracked():
    assert (ROOT / ".nojekyll").exists(), "bez .nojekyll GitHub Pages ne servira tsp/__init__.py"
    # Pythonov keš nije dio stranice i treba da ostane ignorisan.
    files = [
        str(p.relative_to(ROOT))
        for p in WEB.rglob("*")
        if p.is_file() and "__pycache__" not in p.parts
    ]
    result = subprocess.run(
        ["git", "check-ignore", "--stdin"],
        cwd=ROOT,
        input="\n".join(files),
        capture_output=True,
        text=True,
        check=False,
    )
    # 0: nešto je ignorisano; 1: ništa nije; ostalo je greška samog gita.
    assert result.returncode in (0, 1), result.stderr
    assert result.stdout.strip() == "", f"git ignoriše fajlove stranice:\n{result.stdout}"


def test_no_private_paths():
    paths = [ROOT / "README.md", ROOT / "index.html"]
    for folder in (WEB, ROOT / "tools"):
        paths += [
            p
            for p in folder.rglob("*")
            if p.is_file()
            and p.suffix in {".html", ".css", ".js", ".json", ".py", ".md", ".txt", ".svg"}
            and "vendor" not in p.relative_to(ROOT).parts
            and "__pycache__" not in p.parts
        ]
    for path in paths:
        assert "/Users/" not in path.read_text(encoding="utf-8"), (
            f"{path.relative_to(ROOT)}: privatna putanja"
        )


def test_repo_url_only_in_config():
    config = (WEB / "js" / "config.js").read_text(encoding="utf-8")
    match = re.search(r'export const REPO_URL = "([^"]*)";', config)
    assert match, "config.js ne izvozi REPO_URL kao tekst"
    url = match.group(1)
    assert url == "" or url.startswith("https://github.com/"), url
    # Adresa stoji na jednom mjestu, da je autor pred objavljivanje mijenja samo tu.
    others = [p for p in own_files(".html", ".css", ".js", ".json") if p.name != "config.js"]
    for path in [*others, ROOT / "index.html"]:
        text = path.read_text(encoding="utf-8")
        assert "REPO_URL =" not in text, f"{path.relative_to(ROOT)}: druga definicija REPO_URL"
        assert "PRIVREMENO" not in text, (
            f"{path.relative_to(ROOT)}: privremena adresa van config.js"
        )
        if url:
            assert url not in text, f"{path.relative_to(ROOT)}: adresa repozitorija van config.js"


def test_page_is_responsive():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    viewport = re.search(r'<meta name="viewport" content="([^"]*)"', html)
    assert viewport, "index.html nema viewport meta"
    parts = {part.strip() for part in viewport.group(1).split(",")}
    assert {"width=device-width", "initial-scale=1", "viewport-fit=cover"} <= parts, parts
    # Zumiranje ostaje dozvoljeno (pristupačnost).
    assert not any(p.startswith(("user-scalable", "maximum-scale")) for p in parts), parts
    assert "narrow-note" not in html, "traka „pravljena za 1280 px” više ne treba"
    assert 'class="menu-toggle"' in html and 'aria-controls="site-menu"' in html
    css = "\n".join(p.read_text(encoding="utf-8") for p in sorted((WEB / "css").glob("*.css")))
    assert not re.search(r"body\s*\{[^}]*min-width:\s*1280px", css), (
        "tijelo ne smije imati najmanju širinu"
    )
    assert "env(safe-area-inset-left" in css and "env(safe-area-inset-bottom" in css
    # Raspored za računar ostaje netaknut: sva pravila za uže ekrane su u responsive.css.
    assert '<link rel="stylesheet" href="css/responsive.css"' in html
    responsive = (WEB / "css" / "responsive.css").read_text(encoding="utf-8")
    assert "@media (max-width: 1279px)" in responsive
    # Položen telefon ima svoj raspored: zaglavlje ne ostaje zalijepljeno, da platno dobije visinu.
    landscape = re.search(
        r"@media \(max-width: 1023px\) and \(max-height: \d+px\) and \(orientation: landscape\) \{(.*?)\n\}",
        responsive,
        re.DOTALL,
    )
    assert landscape, "nema pravila za položen telefon"
    assert re.search(r"\.site-header\s*\{[^}]*position:\s*relative", landscape.group(1))
