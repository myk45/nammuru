"""A small Nostr relay for tests: standard library only, everything in memory.
Like the public ones, it never returns more than 500 records for one filter."""
import base64, hashlib, json, socketserver, struct, threading

LIMIT = 500

def tags(event, name): return {t[1] for t in event["tags"] if len(t) > 1 and t[0] == name}
def matches(f, e):
    return (e["kind"] in f.get("kinds", [e["kind"]]) and e["pubkey"] in f.get("authors", [e["pubkey"]]) and e["id"] in f.get("ids", [e["id"]])
            and f.get("since", 0) <= e["created_at"] <= f.get("until", 1 << 60) and all(set(v) & tags(e, k[1:]) for k, v in f.items() if k[0] == "#"))

class Handler(socketserver.StreamRequestHandler):
    def reply(self, message):
        data = json.dumps(message).encode(); n = len(data)
        size = bytes([n]) if n < 126 else b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n)
        with self.sending: self.wfile.write(b"\x81" + size + data); self.wfile.flush()

    def frame(self):
        out = b""
        while True:
            head = self.rfile.read(2)
            if len(head) < 2 or head[0] & 15 == 8: return None
            n = head[1] & 127
            if n == 126: n = struct.unpack(">H", self.rfile.read(2))[0]
            elif n == 127: n = struct.unpack(">Q", self.rfile.read(8))[0]
            mask = self.rfile.read(4); data = self.rfile.read(n)
            data = bytes(c ^ mask[i % 4] for i, c in enumerate(data))
            if head[0] & 15 in (9, 10): continue
            out += data
            if head[0] & 128: return out

    def handle(self):
        self.sending = threading.Lock(); key = ""
        while line := self.rfile.readline().strip():
            if line.lower().startswith(b"sec-websocket-key:"): key = line.split(b":", 1)[1].strip().decode()
        if not key: return
        accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
        self.wfile.write(f"HTTP/1.1 101 Switching\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n".encode()); self.wfile.flush()
        s = self.server
        try:
            while (data := self.frame()) is not None:
                m = json.loads(data)
                if m[0] == "EVENT": self.store(s, m[1])
                elif m[0] == "REQ": self.answer(s, m[1], m[2:])
                elif m[0] == "CLOSE":
                    with s.lock: s.subs.pop((self, m[1]), None)
        except OSError: pass
        finally:
            with s.lock:
                for k in [k for k in s.subs if k[0] is self]: del s.subs[k]

    def store(self, s, e):
        self.reply(["OK", e["id"], True, ""])
        s.put(e)

    def answer(self, s, sub, filters):
        with s.lock:
            s.subs[(self, sub)] = filters; found = {}
            for f in filters:
                hits = sorted((e for e in s.events.values() if matches(f, e)), key=lambda e: -e["created_at"])
                found.update((e["id"], e) for e in hits[:min(LIMIT, f.get("limit", LIMIT))])
        for e in found.values(): self.reply(["EVENT", sub, e])
        self.reply(["EOSE", sub])

class Relay(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True
    def __init__(self, port=0):
        super().__init__(("127.0.0.1", port), Handler)
        self.lock = threading.RLock(); self.events = {}; self.subs = {}
        threading.Thread(target=self.serve_forever, daemon=True).start()
        self.url = f"ws://127.0.0.1:{self.server_address[1]}"
    def put(self, e):
        """Keep an event, unless a newer one fills its slot, and tell whoever follows it."""
        slot = (e["pubkey"], e["kind"], min(tags(e, "d"), default=""))
        with self.lock:
            old = self.events.get(slot)
            if old and old["created_at"] >= e["created_at"]: return
            self.events[slot] = e
            targets = [k for k, filters in self.subs.items() if any(matches(f, e) for f in filters)]
        for handler, sub in targets:
            try: handler.reply(["EVENT", sub, e])
            except OSError: pass
