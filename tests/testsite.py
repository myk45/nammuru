"""Serves the project for tests, with the outside world replaced: local relays, a local photo host and a blank map style.
The files on disk are not changed; only the settings lines are rewritten as they are served."""
import functools, hashlib, http.server, json, os, re, sys, threading
from relay import Relay

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")

CHECKER = "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"      # the public key of the secret key 1, so tests can play the checker

class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def send(self, status, data=b"", kind="application/json"):
        self.send_response(status); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        path = self.path.split("?")[0]
        photo = re.fullmatch(r"/([0-9a-f]{64})(\.jpg)?", path)
        if photo: return self.send(200, self.server.photos[photo[1]], "image/jpeg") if photo[1] in self.server.photos else self.send(404)
        rules = [(r"LAUNCH = \d+", "LAUNCH = 1797984000")] if self.path.endswith("core.js?raw") else None if self.path.endswith("?raw") else self.server.rules.get(path)
        if not rules: return super().do_GET()
        text = open(os.path.join(ROOT, path[1:]), encoding="utf-8").read()
        for pattern, new in rules:
            text, n = re.subn(pattern, lambda _: new, text)
            assert n == 1, (path, pattern, n)
        self.send(200, text.encode(), "text/html" if path.endswith(".html") else "text/javascript")
    def do_PUT(self):
        data = self.rfile.read(int(self.headers["Content-Length"])); sha = hashlib.sha256(data).hexdigest()
        self.server.photos[sha] = data; self.send(200, json.dumps({"sha256": sha}).encode())
    def do_DELETE(self): self.send(200 if self.server.photos.pop(self.path[1:65], None) else 404)

def start(port=0):
    relays = [Relay(), Relay()]
    s = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=ROOT)); s.daemon_threads = True
    here = f"127.0.0.1:{s.server_address[1]}"; urls = [r.url for r in relays]
    s.photos = {}
    csp = (r"connect-src 'self'", "connect-src 'self' " + " ".join(urls))
    s.rules = {
        "/web/index.html": [csp], "/web/moderate.html": [csp],
        "/web/js/config.js": [(r"RELAYS = \[.*?\]", "RELAYS = " + json.dumps(urls)), (r'MAP_STYLE = ".*?"', 'MAP_STYLE = "/tests/fixtures/style.json"')],
        "/web/js/flags.js": [(r"PHOTO_CHECK = \w+", "PHOTO_CHECK = " + os.environ.get("PHOTO_CHECK", "false"))],
        "/web/js/core.js": [(r'PHOTO_SCHEME = ".*?"', 'PHOTO_SCHEME = "http://"'), (r"HOSTS = \[.*?\]", f'HOSTS = ["{here}"]'),
            (r"LAUNCH = \d+", "LAUNCH = 1797984000"), (r"PHOTO_FROM = \d+", "PHOTO_FROM = 1798000000"), (r'CHECKER = ".*?"', f'CHECKER = "{CHECKER}"')]}
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://{here}", s, relays

if __name__ == "__main__":
    base, _, _ = start(int(sys.argv[1]) if len(sys.argv) > 1 else 8377)
    print(f"{base}/web/index.html?ns=dev  (Ctrl+C to stop)"); threading.Event().wait()
