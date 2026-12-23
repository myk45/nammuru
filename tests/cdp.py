"""Evaluate JS in the debug APK's WebView: cdp.py 'expression'. Needs adb forward tcp:9333."""
import base64, json, os, socket, struct, sys, urllib.request
def ev(expr):
    u = json.load(urllib.request.urlopen("http://127.0.0.1:9333/json"))[0]["webSocketDebuggerUrl"]
    s = socket.create_connection(("127.0.0.1", 9333), 5); s.settimeout(30)
    s.sendall(f"GET {u.split('9333')[1]} HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
    f = s.makefile("rb")
    while f.readline() != b"\r\n": pass
    d = json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": expr, "awaitPromise": True, "returnByValue": True, "userGesture": True}}).encode()
    s.sendall(b"\x81" + (bytes([128 | len(d)]) if len(d) < 126 else bytes([254]) + struct.pack(">H", len(d))) + b"\0\0\0\0" + d)
    while True:
        h = f.read(2); n = h[1] & 127
        if n == 126: n = struct.unpack(">H", f.read(2))[0]
        elif n == 127: n = struct.unpack(">Q", f.read(8))[0]
        m = json.loads(f.read(n))
        if m.get("id") == 1: return m["result"].get("result", {}).get("value", m)
if __name__ == "__main__": print(ev(sys.argv[1]))
