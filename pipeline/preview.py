"""Loopback-only preview of the game and comparison, without the cloud API."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
FILES = {"index.html", "version.json", "style.css", "touch.css", "ui.css"}
DIRS = {"src", "vendor", "data", "assets"}


class Preview(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        name = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
        if name == "docs/comparison/":
            name += "index.html"
        candidate = (ROOT / name).resolve()
        if candidate.is_relative_to(ROOT) and candidate.is_file():
            rel = candidate.relative_to(ROOT)
            if rel.parts[0] in DIRS or rel.as_posix() in FILES or rel.parts[:2] == ("docs", "comparison"):
                self.path = "/" + rel.as_posix()
                return super().send_head()
        self.send_error(404)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    ThreadingHTTPServer.request_queue_size = 128
    with ThreadingHTTPServer(("127.0.0.1", args.port), Preview) as server:
        print(f"http://127.0.0.1:{args.port}/?net=local", flush=True)
        server.serve_forever()
