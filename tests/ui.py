"""What every browser test needs: open the app, press things, wait for text, count failures."""
import os, sys, time
from concurrent.futures import ThreadPoolExecutor
from ff import CACHE, FF

LIVE = "--live" in sys.argv          # test the published site and the public relays instead
if LIVE: WEB = os.environ.get("SITE", "https://myk45.github.io/nammuru")   # SITE: try a local copy with the real services
else:
    import testsite
    ROOT, SERVER, RELAYS = testsite.start(); WEB = ROOT + "/web"
NS = "t%d%d" % (time.time(), os.getpid())
URL = f"{WEB}/index.html?ns={NS}"
ROAD = (77.5836, 12.93)              # a spot in Byrasandra with roads all around
PHONE = (450, 850)
PHOTO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "road.jpg")

failures = []                       # a list, because every suite imports it: a plain number would stay 0 there
began = time.time()
def ok(name, passed, detail=""):
    if not passed: failures.append(name)
    print(("ok   " if passed else "FAIL ") + f"{time.time() - began:5.1f}s  " + name + ("" if passed else f"  [{str(detail)[:300]}]"), flush=True)
    return passed
def finish(name, *browsers):
    with ThreadPoolExecutor(4) as ex: list(ex.map(lambda b: b and b.quit(), browsers))
    print(name + (" FAILED" if failures or sys.exc_info()[0] else " PASSED"), flush=True)

class App(FF):
    """One person's browser."""
    def __init__(self, size=(1200, 800), new=False, view=ROAD, zoom=16.5):
        super().__init__(*size)
        self.go(WEB + "/style.css")  # same origin, so storage can be prepared before the app starts
        self.js("localStorage.setItem('sk.view',JSON.stringify({center:[arguments[0],arguments[1]],zoom:arguments[2]}))", *view, zoom)
        self.load()
        if not new: self.js("localStorage.removeItem('sk.new')")
    def load(self, hash="", ready=True):
        self.go("about:blank"); self.go(URL + hash)
        if ready: self.wait("document.body.dataset.ready==='1'", 45)
    def page(self, src):
        """Evaluate with the page's own objects in scope. The page itself forbids eval, so this runs beside it."""
        body = src if src.endswith(";0") else f"return ({src})"
        return self.js("with(window.wrappedJSObject||window){" + body + "}")
    def page_until(self, src, t=20):
        end = time.time() + t
        while time.time() < end:
            if self.page(src): return True
            time.sleep(.25)
        return False
    def text(self): return self.js("return document.getElementById('sheet').hidden?'':document.getElementById('body').innerText")
    def box(self):
        """The text of the box on screen, once one has opened."""
        self.until("document.querySelector('dialog[open]')", 10)
        return self.js("const d=[...document.querySelectorAll('dialog[open]')].pop();return d?d.innerText:''")
    def toast(self): return self.js("const t=document.getElementById('toast');return t.hidden?'':t.textContent")
    def until(self, src, t=20):
        try: return self.wait(src, t)
        except TimeoutError: return False
    def has(self, s, t=20): return bool(self.until("document.getElementById('body').innerText.includes(%r)" % s, t))
    def lacks(self, s, t=20): return bool(self.until("!document.getElementById('body').innerText.includes(%r)" % s, t))
    def press(self, label, inside="#body", nth=0):
        """Press a button by how its label starts, once it is there and enabled."""
        find = "[...document.querySelectorAll(%r)].filter(b=>b.textContent.startsWith(%r)&&!b.disabled)[%d]" % (inside + " button", label, nth)
        if not self.until("!!" + find, 15): raise AssertionError(f"no button {label!r} in: {self.box() or self.text()}")
        self.js(f"const b={find};setTimeout(()=>b.click(),0)"); time.sleep(.15)
    def choose(self, label): self.press(label, "dialog[open]"); time.sleep(.2)
    def fill(self, *values):
        """Type into the box on screen, once it has opened."""
        if not self.until("document.querySelectorAll('dialog[open] input').length>=%d" % len(values), 15): raise AssertionError("no box to type in: " + self.text())
        self.js("const i=document.querySelectorAll('dialog[open] input');arguments[0].forEach((v,n)=>{i[n].value=v})", list(values))
    def tap_road(self):
        """A real click on a road nobody owns. Returns its link."""
        x0 = 480 if self.js("return innerWidth") > 760 else 60
        find = "(()=>{const c=__sk.map.getCanvas();for(let y=200;y<c.clientHeight-150;y+=7)for(let x=%d;x<c.clientWidth-60;x+=9)if(__sk.map.queryRenderedFeatures([x,y],{layers:['road']}).length)return [x,y]})()" % x0
        for _ in range(60):
            at = self.page("JSON.stringify(%s||null)" % find)
            if at != "null": break
            time.sleep(.25)
        self.click(*eval(at)); self.wait("!document.getElementById('sheet').hidden", 10); time.sleep(.3)
        return self.js("return location.hash")
    def me(self): self.js("document.getElementById('me').click()"); time.sleep(.3)
    def score(self): return self.js("const s=document.querySelector('.score b');return s?s.textContent:''")
    def key(self): return self.page("localStorage['sk.key']")
    def link(self): return self.page("location.origin+location.pathname+location.search+'#me='+NostrTools.nip19.nsecEncode(Uint8Array.from(localStorage['sk.key'].match(/../g),x=>parseInt(x,16)))")
    def auto_name(self): return self.page("__sk.core.autoName(NostrTools.getPublicKey(Uint8Array.from(localStorage['sk.key'].match(/../g),x=>parseInt(x,16))))")
    def photo(self, path, inside="#body", t=30):
        """Choose a photo. The screen may redraw between finding the field and using it, so try again if it was replaced."""
        end = time.time() + t
        while True:
            try:
                f = self.cmd("WebDriver:FindElement", {"using": "css selector", "value": inside + " input[type=file]"})["value"]
                return self.cmd("WebDriver:ElementSendKeys", {"id": list(f.values())[0], "text": os.path.realpath(path)})
            except RuntimeError as e:
                if time.time() > end or not any(x in str(e) for x in ("Unable to locate", "stale")): raise
                time.sleep(.25)
    def report(self, *problems):
        """Report problems with a photo, which every report needs."""
        for x in problems: self.press(x)
        # The photo of the last report goes away once it is saved. If one is still there after that, take it off.
        if not self.until("document.querySelector('#body input[type=file]')", 3): self.press("Remove")
        self.photo(PHOTO); self.press("Report issue")
    def resolve(self, **k):
        """Mark an issue as fixed, with a photo of the fix."""
        self.press("Mark as resolved", **k); self.until("document.querySelector('dialog[open] input[type=file]')", 10); self.photo(PHOTO, "dialog[open]")
        self.press("Mark as resolved", "dialog[open]"); time.sleep(.2)
    def shoot(self, name): self.shot(os.path.join(CACHE, name + ".png"))

def people(*options):
    """Start several browsers at once."""
    with ThreadPoolExecutor(len(options)) as ex: return list(ex.map(lambda o: App(**o), options))
