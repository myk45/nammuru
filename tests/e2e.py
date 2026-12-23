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
def dlg(b): return b.js("const d=document.querySelector('dialog[open]');return d?d.innerText:''")
def pick(b, label): ok("choice " + label, b.js("const x=[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.startsWith(arguments[0]));if(x)setTimeout(()=>x.click(),0);return !!x", label)); time.sleep(.4)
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
    ok("sheet is short: owner, report, three contacts", "No owner yet" in t and "MLA" in t and "ngineer" in t and not any(x in t for x in ("Corporator", "Helpline", "public work", "Sources")))
    hrefs = lambda b: b.js("return [...document.querySelectorAll('#body a.act')].map(x=>x.getAttribute('href'))")
    ok("call, whatsapp, sms, email links", all(any(h.startswith(p) for h in hrefs(a)) for p in ("tel:+91", "https://wa.me/91", "sms:+91", "mailto:")))
    def colour(b): return b.js(W + "return K.map.queryRenderedFeatures({layers:['sel-case']}).map(f=>f.properties.own+' '+JSON.stringify(f.layer.paint['line-color']))[0]")
    time.sleep(1); c = colour(a); ok("unowned road is orange: " + str(c), c.startswith("0 ") and "0.4" in c); a.shot(SHOTS + "/s_desktop.png")
    link = a.js("return location.hash"); b.go(U + link); b.wait("document.body.dataset.ready==='1'", 40); b.wait("!document.getElementById('sheet').hidden", 15)
    ok("shared link opens the same place", b.js("return document.querySelector('h1').textContent") == a.js("return document.querySelector('h1').textContent"))
    has = lambda b, s, t=20: b.wait("document.getElementById('body').innerText.includes(%r)" % s, t)
    press(b, "Own this road"); time.sleep(.4); ok("a new browser is asked first", "used Streetkeeper before" in dlg(b)); pick(b, "I'm new")
    b.wait("(document.querySelector('dialog[open]')||{innerText:''}).innerText.includes('private link')", 20); ok("offers the private link once", True); pick(b, "Not now"); has(a, "Owned by"); ok("other browser sees the owner live", True); has(a, "Good"); has(a, "No current issues"); ok("no issues scores 10, Good", a.js("return document.querySelector('.score b').textContent") == "10")
    for _ in range(20):
        c = colour(a) or ""
        if c.startswith("1 "): break
        time.sleep(.25)
    ok("owned road is not orange: " + c, c.startswith("1 "))
    press(a, "Pothole"); press(a, "Garbage")
    f = a.cmd("WebDriver:FindElement", {"using": "css selector", "value": "#body input[type=file]"})["value"]
    a.cmd("WebDriver:ElementSendKeys", {"id": list(f.values())[0], "text": os.path.join(os.path.realpath(SHOTS), "road.jpg")})
    has(a, "Photo added", 45); ok("photo uploaded", True)
    m = [h for h in hrefs(a) if h.startswith(("https://wa.me", "sms:", "mailto:"))]
    ok("every message includes the photo link", m and all("Photo%3A%20https%3A%2F%2F" in h and "Pothole" in h for h in m))
    press(a, "Report issue"); time.sleep(.4); pick(a, "I'm new"); a.wait("(document.querySelector('dialog[open]')||{innerText:''}).innerText.includes('private link')", 20); pick(a, "Not now"); has(b, "Current issues (1)"); ok("issue reaches the owner", "Pothole, Garbage" in text(b)); has(b, "Fair")
    ok("score fell to 5", b.js("return document.querySelector('.score b').textContent") == "5")
    b.js("document.querySelector('.thumb').scrollIntoView({block:'center'})"); b.wait("document.querySelector('.thumb img').naturalWidth>0", 20); ok("photo shows for the owner", True)
    press(a, "Remove"); time.sleep(3); u = b.js("return document.querySelector('.thumb img').src")
    ok("removing the draft photo keeps the published one", a.cmd("WebDriver:ExecuteAsyncScript", {"script": "const d=arguments[1];fetch(arguments[0],{cache:'no-store'}).then(r=>d(r.status),()=>d(0))", "args": [u], "sandbox": None})["value"] == 200)
    n = b.js("return document.querySelector('.thumb img').src"); a.shot(SHOTS + "/s_sent.png"); b.shot(SHOTS + "/s_phone.png")
    def yes(x, label):
        press(x, label); time.sleep(.3)
        ok("asks first", x.js("const b=document.querySelector('dialog[open] .main');if(b)setTimeout(()=>b.click(),0);return !!b"))
    ok("status says reported", "Status: 1 reported, no ticket yet" in text(b))
    press(b, "Ticket raised?"); time.sleep(.4); b.js("document.querySelector('dialog input').value='GBA-4471'"); pick(b, "Save"); has(a, "Ticket raised: GBA-4471"); ok("ticket number reaches the reporter", "Status: 1 ticket raised" in text(a)); b.shot(SHOTS + "/s_ticket.png")
    press(b, "Mark as resolved"); has(a, "No current issues"); ok("resolved issue is listed", "Resolved (1)" in text(a)); ok("owner marks it fixed, score back to 10", a.js("return document.querySelector('.score b').textContent") == "10")
    a.go("about:blank"); a.go(U + link); a.wait("document.body.dataset.ready==='1'", 40); has(a, "No current issues"); press(a, "Streetlight"); press(a, "Report issue"); has(b, "Current issues (1)")
    yes(b, "Flag"); has(b, "No current issues"); ok("flagging hides it for the flagger", "Current issues (1)" in text(a))
    yes(a, "Delete"); has(a, "No current issues"); ok("author can delete a report", True)
    b.go("about:blank"); b.go(U + link); b.wait("document.body.dataset.ready==='1'", 40); has(b, "You own this"); ok("ownership survives a reload", True)
    n0 = a.js("return document.querySelectorAll('.badge').length"); ok("every contact starts unverified", n0 >= 2 and a.js("return document.querySelectorAll('.badge.yes').length") == 0)
    press(b, "Unverified"); time.sleep(.3); b.js("[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent.startsWith('Yes')).click()")
    has(a, "\nVerified"); ok("a confirmed contact shows a check mark to others", a.js("return document.querySelectorAll('.badge.yes svg').length") == 1)
    press(b, "Verified"); time.sleep(.3); b.js("[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent.startsWith('No')).click()")
    a.wait("!document.querySelector('.badge.yes')", 20); ok("a changed answer replaces the first", True)
    press(b, "Give up"); time.sleep(.3); b.js("[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent=='Cancel').click()"); time.sleep(1); ok("cancel keeps the road", "You own this" in text(b))
    yes(b, "Give up"); has(a, "No owner yet"); ok("release reaches the other browser", True)
    # Leave no sample photo behind on the public hosts.
    a.js(W + """w.eval(`(async()=>{const sha='${arguments[0].match(/[0-9a-f]{64}/)[0]}',n=Math.floor(Date.now()/1000),sk=Uint8Array.from(localStorage['sk.key'].match(/../g),b=>parseInt(b,16));
      const A='Nostr '+btoa(JSON.stringify(NostrTools.finalizeEvent({kind:24242,created_at:n-5,content:'delete',tags:[['t','delete'],['x',sha],['expiration',''+(n+600)]]},sk)));
      window.__del=(await Promise.allSettled(Core.HOSTS.map(h=>fetch('https://'+h+'/'+sha,{method:'DELETE',headers:{Authorization:A}}).then(r=>r.status)))).map(r=>r.value).join()})()`)""", n)
    print("cleanup", a.wait("(window.wrappedJSObject||window).__del", 20))
    print("E2E PASSED")
finally:
    with ThreadPoolExecutor(2) as ex: list(ex.map(lambda x: x.quit(), (a, b)))
