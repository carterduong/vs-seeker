#!/usr/bin/env python3
"""vs-seeker: a local match log for Pokemon TCG Live.

    python3 vs_seeker.py            start it and open the browser
    python3 vs_seeker.py --demo     the same, with sample matches and no access to the game
    python3 vs_seeker.py install | remove | status

Listens on 127.0.0.1 only and makes no outgoing connections.
"""
import argparse
import csv
import http.server
import io
import json
import os
import sys
import tempfile
import threading
import urllib.parse
import urllib.request
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import game                                                     # noqa: E402
from store import Store                                         # noqa: E402

PORT = 7429
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml"}
# The browser enforces this too: the page cannot load from, or send to, anywhere else.
CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"


def to_csv(matches):
    cols = ("at", "account", "queue", "deck", "opponent", "opponent_deck", "result", "first", "prizes",
            "opp_prizes", "turns", "ms", "points", "points_after", "elo", "elo_after", "note")
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(cols)
    for m in matches:
        if m["hidden"]:
            continue
        row = [m[c] for c in cols]
        # Names come from other players. Keep spreadsheets from running one as a formula.
        w.writerow(["'" + v if isinstance(v, str) and v[:1] in "=+-@\t" and v else v for v in row])
    return out.getvalue()


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, code=200, kind="application/json; charset=utf-8", extra=()):
        if not isinstance(body, bytes):
            body = (body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)).encode("utf-8")
        self.send_response(code)
        for k, v in (("Content-Type", kind), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"),
                     ("Content-Security-Policy", CSP), ("X-Content-Type-Options", "nosniff")) + tuple(extra):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        """Refuse any request another website could have caused."""
        port = self.server.server_address[1]
        hosts = {"127.0.0.1:%d" % port, "localhost:%d" % port}
        origin = self.headers.get("Origin")
        ok = self.headers.get("Host") in hosts and (origin is None or origin in {"http://" + h for h in hosts})
        if self.command == "POST":
            ok = ok and self.headers.get("Content-Type") == "application/json"
        if not ok:
            self.reply({"error": "Not allowed."}, 403)
        return ok

    def status(self):
        return {"state": "demo"} if self.server.demo else game.status()

    def do_GET(self):
        if not self.local():
            return
        url = urllib.parse.urlsplit(self.path)
        query = dict(urllib.parse.parse_qsl(url.query))
        store = self.server.store
        if url.path == "/api/ping":
            return self.reply({"app": "vs-seeker"})
        if url.path == "/api/status":
            return self.reply(self.status())
        if url.path == "/api/matches":
            rev = store.revision()
            if query.get("rev") == rev:
                return self.reply({"rev": rev})
            return self.reply({"rev": rev, "matches": [
                {k: v for k, v in m.items() if k[0] != "_"} for m in store.matches()]})
        if url.path == "/api/match":
            try:
                return self.reply(store.detail(query.get("id")))
            except KeyError:
                return self.reply({"error": "That match is not in the log."}, 404)
        if url.path == "/api/export.csv":
            return self.reply(to_csv(store.matches()), kind="text/csv; charset=utf-8",
                              extra=(("Content-Disposition", "attachment; filename=vs-seeker.csv"),))
        name = "index.html" if url.path == "/" else os.path.basename(url.path)
        path = os.path.join(HERE, "static", name)
        if url.path not in ("/", "/" + name) or os.path.splitext(name)[1] not in TYPES or not os.path.isfile(path):
            return self.reply({"error": "Not found."}, 404)
        with open(path, "rb") as fh:
            self.reply(fh.read(), kind=TYPES[os.path.splitext(name)[1]])

    def do_POST(self):
        if not self.local():
            return
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 < size <= 65536:
                raise ValueError
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.reply({"error": "That request could not be read."}, 400)
        try:
            if self.path == "/api/match":
                self.server.store.edit(body.get("id"), body)
                return self.reply({"ok": True})
            if self.path == "/api/recorder" and body.get("action") in ("install", "remove"):
                if self.server.demo:
                    raise game.Problem("This is the sample log. Open vs-seeker normally to install the recorder.")
                getattr(game, body["action"])()
                return self.reply(self.status())
            if self.path == "/api/quit":
                self.reply({"ok": True})
                threading.Thread(target=self.server.shutdown).start()
                return None
        except KeyError:
            return self.reply({"error": "That match is not in the log."}, 404)
        except game.Problem as why:
            return self.reply({"error": str(why)}, 409)
        except Exception as why:
            return self.reply({"error": "%s: %s" % (type(why).__name__, why)}, 500)
        return self.reply({"error": "Not found."}, 404)


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


def serve(port, demo, browser):
    url = "http://127.0.0.1:%d/" % port
    if demo:
        import demo as sample
        folder = tempfile.mkdtemp(prefix="vs-seeker-demo-")
        sample.write(folder)
        store = Store(folder)
    else:
        store = Store(game.DATA, [game.CBREW])
    try:
        server = Server(("127.0.0.1", port), Handler)
    except OSError:
        try:
            ours = json.load(urllib.request.urlopen(url + "api/ping", timeout=3)).get("app") == "vs-seeker"
        except Exception:
            ours = False
        if not ours:
            sys.exit("Port %d is in use by something else. Try --port %d." % (port, port + 10))
        if browser:
            webbrowser.open(url)         # already running, so just show it
        return
    server.store, server.demo = store, demo
    print("vs-seeker is at " + url)
    if browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", nargs="?", choices=("serve", "install", "remove", "status"), default="serve")
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--port", type=int)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    if args.command == "serve":
        return serve(args.port or PORT + args.demo, args.demo, not args.no_browser)
    try:
        if args.command != "status":
            getattr(game, args.command)()
        print(json.dumps(game.status(), indent=1))
    except game.Problem as why:
        sys.exit(str(why))


if __name__ == "__main__":
    main()
