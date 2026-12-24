"""Tiny Firefox driver over Marionette; standard library only."""
import base64, json, os, shutil, socket, subprocess, tempfile, time

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache")
def free_port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

class FF:
    # FF_SCREEN=1 opens real windows: machines without a graphics card only get WebGL that way, on a virtual screen.
    def __init__(self, w=1200, h=800, port=None):
        port = port or free_port()
        # Snap Firefox can only see non-hidden folders in home.
        os.makedirs(CACHE, exist_ok=True)
        self.dir = tempfile.mkdtemp(prefix="ff-profile-", dir=CACHE)
        with open(os.path.join(self.dir, "user.js"), "w") as f:
            f.write(f'user_pref("marionette.port", {port});user_pref("webgl.force-enabled", true);user_pref("geo.enabled", false);user_pref("media.navigator.streams.fake", true);user_pref("media.navigator.permission.disabled", true);user_pref("browser.shell.checkDefaultBrowser", false);user_pref("datareporting.policy.dataSubmissionEnabled", false);user_pref("app.update.enabled", false);')
            if os.environ.get("FF_CALM"): f.write('user_pref("ui.prefersReducedMotion", 1);')      # a phone with animations turned off
        self.p = subprocess.Popen(["firefox", *([] if os.environ.get("FF_SCREEN") else ["--headless"]), "--marionette", "--no-remote", "--profile", self.dir, f"--width={w}", f"--height={h}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try: self.s = socket.create_connection(("127.0.0.1", port), 2); break
            except OSError: time.sleep(0.3)
        self.s.settimeout(60); self.n = 0; self._recv()
        self.cmd("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {"unhandledPromptBehavior": "ignore"}}})
        self.cmd("WebDriver:SetWindowRect", {"width": w, "height": h})
    def _recv(self):
        b = b""
        while not b.endswith(b":"): b += self.s.recv(1)
        n = int(b[:-1]); d = b""
        while len(d) < n: d += self.s.recv(n - len(d))
        return json.loads(d)
    def cmd(self, name, args=None):
        self.n += 1; m = json.dumps([0, self.n, name, args or {}]).encode()
        self.s.sendall(str(len(m)).encode() + b":" + m); r = self._recv()
        if r[2]: raise RuntimeError(r[2]["message"])
        return r[3]
    def go(self, u): self.cmd("WebDriver:Navigate", {"url": u})
    def js(self, src, *a): return self.cmd("WebDriver:ExecuteScript", {"script": src, "args": list(a), "sandbox": None})["value"]
    def wait(self, src, t=30):
        end = time.time() + t
        while time.time() < end:
            v = self.js("return " + src)
            if v: return v
            time.sleep(0.25)
        raise TimeoutError(src)
    def click(self, x, y):
        self.cmd("WebDriver:PerformActions", {"actions": [{"type": "pointer", "id": "m", "parameters": {"pointerType": "mouse"}, "actions": [
            {"type": "pointerMove", "x": int(x), "y": int(y), "duration": 0}, {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}]}]})
    def shot(self, path): open(path, "wb").write(base64.b64decode(self.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]))
    def quit(self):
        try: self.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
        except Exception: pass
        try: self.p.wait(10)
        except subprocess.TimeoutExpired: self.p.terminate()
        shutil.rmtree(self.dir, ignore_errors=True)
