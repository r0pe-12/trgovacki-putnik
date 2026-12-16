"""Lokalni server za mjerenja u browseru.

python3 tools/bench_server.py [--port 8765]

Servira korijen repozitorija kao `python3 -m http.server`, a tijelo svakog
`POST /bench-result` dopisuje kao jedan red u benchmarks/browser/results.jsonl.
Sluša samo na 127.0.0.1.
"""

import argparse
import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "benchmarks" / "browser" / "results.jsonl"
MAX_BODY = 4 * 1024 * 1024


class Handler(SimpleHTTPRequestHandler):
    """Statični fajlovi i prijem rezultata mjerenja."""

    def do_POST(self) -> None:
        if self.path != "/bench-result":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_BODY:
            self.send_error(400)
            return
        try:
            record = json.loads(self.rfile.read(length))
        except ValueError:
            self.send_error(400)
            return
        # Ponovno pisanje garantuje da je zapis tačno jedan red.
        line = json.dumps(record, ensure_ascii=False, separators=(",", ":"))
        RESULTS.parent.mkdir(parents=True, exist_ok=True)
        with RESULTS.open("a", encoding="utf-8") as file:
            file.write(line + "\n")
        self.send_response(204)
        self.end_headers()

    def end_headers(self) -> None:
        # Browser uvijek pita da li je fajl izmijenjen, pa izmjena koda važi odmah.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format: str, *args: object) -> None:
        if self.command == "POST":
            super().log_message(format, *args)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    handler = partial(Handler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"http://localhost:{args.port}/web/  (rezultati: {RESULTS.relative_to(ROOT)})")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
