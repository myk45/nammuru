"""Two separate browsers: one claims a road, the other must see it, live.
Uses a throwaway namespace on the public relays; records expire after a day."""
import os, sys, time
from concurrent.futures import ThreadPoolExecutor
from ff import FF
BASE = "http://127.0.0.1:8377/web/index.html"
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache")
ns = "t%d" % int(time.time()); U = f"{BASE}?ns={ns}"
W = "const w=window.wrappedJSObject||window,K=w.__sk;"
def ok(n, c):
    print(("ok   " if c else "FAIL ") + n, flush=True)
    if not c: raise SystemExit(1)
def text(b): return b.js("return document.getElementById('sheet').hidden?'':document.getElementById('body').innerText")
def press(b, label): ok("button " + label, b.js("const x=[...document.querySelectorAll('#body button')].find(b=>b.textContent.startsWith(arguments[0]));if(x)setTimeout(()=>x.click(),0);return !!x", label))
with ThreadPoolExecutor(2) as ex:
    a, b = ex.map(lambda q: FF(*q), [(2833, 1200, 800), (2834, 450, 850)])
try:
    a.go(U); a.wait("document.body.dataset.ready==='1'", 40)
    a.js(W + "K.map.jumpTo({center:[77.5836,12.9300],zoom:16.5})"); time.sleep(3)
    # Tap the middle of the longest named road in view, through real pointer events.
    pt = a.js(W + """const r=K.map.getCanvas().getBoundingClientRect();const f=K.map.querySourceFeatures('places').filter(f=>f.geometry.type.endsWith('LineString'));
      for(let y=300;y<650;y+=7)for(let x=500;x<900;x+=9){const h=K.map.queryRenderedFeatures([x,y],{layers:['road']});if(h.length)return [x,y,h[0].properties.id]}return null""")
    ok("roads are drawn", bool(pt)); a.click(pt[0], pt[1]); a.wait("!document.getElementById('sheet').hidden", 10)
    t = text(a); print("---\n" + t + "\n---")
    ok("sheet lists owner and officials", all(s in t for s in ("No owner yet", "MLA,", "Corporator", "1533", "ngineer")))
    hrefs = a.js("return [...document.querySelectorAll('#body a.btn')].map(x=>x.getAttribute('href'))")
    ok("call, whatsapp, sms, email links", all(any(h.startswith(p) for h in hrefs) for p in ("tel:+91", "https://wa.me/91", "sms:+91", "mailto:")))
    a.shot(SHOTS + "/s_desktop.png")
    press(a, "Pothole"); ok("message carries the problem", "Pothole" in a.js("return [...document.querySelectorAll('#body a.btn')].find(x=>x.href.startsWith('https://wa.me')).href"))
    link = a.js("return location.hash"); b.go(U + link); b.wait("document.body.dataset.ready==='1'", 40); b.wait("!document.getElementById('sheet').hidden", 15)
    ok("shared link opens the same place", b.js("return document.querySelector('h1').textContent") == a.js("return document.querySelector('h1').textContent"))
    ok("second visitor sees no owner", "No owner yet" in text(b))
    press(a, "Own this road"); a.wait("document.getElementById('body').innerText.includes('You own this')", 20); ok("claim saved", True)
    b.wait("document.getElementById('body').innerText.includes('Owned by')", 20); ok("other browser sees the owner live", True)
    b.shot(SHOTS + "/s_phone.png")
    press(a, "Post publicly"); b.wait("document.getElementById('body').innerText.includes('Updates')", 20); ok("update reaches the other browser", True)
    a.js("document.getElementById('close').click()"); time.sleep(1.5); a.shot(SHOTS + "/s_owned.png")
    a.go("about:blank"); a.go(U + link); a.wait("document.body.dataset.ready==='1'", 40); a.wait("document.getElementById('body').innerText.includes('You own this')", 20); ok("ownership survives a reload", True)
    press(a, "Give up"); time.sleep(.5)
    try: a.cmd("WebDriver:AcceptAlert")
    except RuntimeError: pass
    b.wait("document.getElementById('body').innerText.includes('No owner yet')", 20); ok("release reaches the other browser", True)
    a.js("document.getElementById('me').click()"); time.sleep(.5); a.shot(SHOTS + "/s_mine.png")
    print("E2E PASSED")
finally:
    with ThreadPoolExecutor(2) as ex: list(ex.map(lambda x: x.quit(), (a, b)))
