#!/usr/bin/env python3
"""Local GPS demo server. Python 3.6+, no third-party dependencies."""
import argparse
import json
import logging
import threading
from recording_store import RecordingStore
from logging.handlers import RotatingFileHandler
from http.server import HTTPServer, SimpleHTTPRequestHandler
from socketserver import ThreadingMixIn
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
# Synthetic route near Seoul Forest; not surveyed walking directions.
ROUTE = {
    "name": "서울숲 주변 · 가상 산책",
    "source": "simulation",
    "speed_mps": 1.4,
    "coordinates": [
        [37.54450, 127.03740], [37.54510, 127.03810],
        [37.54580, 127.03880], [37.54660, 127.03940],
        [37.54730, 127.04020], [37.54780, 127.04120],
        [37.54750, 127.04230], [37.54680, 127.04290],
        [37.54600, 127.04240], [37.54520, 127.04170],
        [37.54440, 127.04090], [37.54380, 127.04000],
        [37.54370, 127.03890], [37.54400, 127.03800],
        [37.54450, 127.03740],
    ],
}


STORE = RecordingStore(ROOT)


class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # Static paths are checked against the explicit allowlist in do_GET/HEAD.
        # Python 3.6 does not support SimpleHTTPRequestHandler(directory=).
        return str(PUBLIC / urlsplit(path).path.lstrip("/"))

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/health":
            return self.send_json({"status": "ok", "mode": "recording" if self.server.recordings_allowed and STORE.listing() else "simulation", "version": "1.1.0"})
        if path == "/api/recordings":
            return self.send_json(STORE.listing() if self.server.recordings_allowed else [])
        if path == "/api/route":
            selected = parse_qs(urlsplit(self.path).query).get("recording", [None])[0]
            if selected is not None:
                if not self.server.recordings_allowed:
                    return self.send_error(403)
                track = STORE.get(selected)
                if track is None:
                    return self.send_error(404)
                return self.send_json(track)
            return self.send_json(ROUTE)
        # Serve only the app's explicit assets, never project files or logs.
        if path not in ("/", "/index.html", "/history.html", "/memories.html", "/settings.html", "/style.css", "/app.js", "/simulation.mjs", "/favicon.svg", "/personal.js", "/personal.css", "/personal-store.mjs", "/vendor/exifr.mjs", "/vendor/exifr-LICENSE.txt"):
            return self.send_error(404)
        super().do_GET()

    def do_HEAD(self):
        if urlsplit(self.path).path not in ("/", "/index.html", "/history.html", "/memories.html", "/settings.html", "/style.css", "/app.js", "/simulation.mjs", "/favicon.svg", "/personal.js", "/personal.css", "/personal-store.mjs", "/vendor/exifr.mjs", "/vendor/exifr-LICENSE.txt"):
            return self.send_error(404)
        super().do_HEAD()

    def guess_type(self, path):
        if str(path).endswith(".mjs"):
            return "text/javascript"
        return super().guess_type(path)

    def send_json(self, data):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, fmt, *args):
        logging.info("%s %s", self.client_address[0], fmt % args)


def main():
    parser = argparse.ArgumentParser(description="가짜 GPS 이동 경로 웹 지도")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=8000, type=int)
    parser.add_argument("--allow-recordings-lan", action="store_true",
                        help="신뢰하는 LAN에서 개인 GPS 기록 공유를 명시적으로 허용")
    args = parser.parse_args()
    STORE.refresh()
    if STORE.listing() and args.host not in ("127.0.0.1", "localhost", "::1") and not args.allow_recordings_lan:
        parser.error("기록을 LAN에 제공하려면 --allow-recordings-lan을 명시하세요. 또는 SSH 터널을 사용하세요.")
    (ROOT / "logs").mkdir(exist_ok=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.StreamHandler(), RotatingFileHandler(
                            ROOT / "logs" / "server.log", maxBytes=1_000_000,
                            backupCount=2, encoding="utf-8")])
    try:
        server = ThreadingHTTPServer((args.host, args.port), Handler)
    except OSError:
        logging.exception("서버 시작 실패. 주소와 포트 사용 여부를 확인하세요.")
        return 1
    server.recordings_allowed = args.host in ("127.0.0.1", "localhost", "::1") or args.allow_recordings_lan
    stop = threading.Event()
    watcher = threading.Thread(target=STORE.watch, args=(stop,), daemon=True)
    watcher.start()
    logging.info("GPS demo: http://%s:%s · mode=%s · stop=Ctrl+C", args.host, args.port,
                 "recording" if STORE.listing() else "simulation")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logging.info("서버 종료")
    finally:
        stop.set()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
