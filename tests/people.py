"""Messages between two people, then the same account in a fresh browser, as in incognito.
Uses a throwaway namespace on the public relays; records expire after a day."""
import os, sys, time
from concurrent.futures import ThreadPoolExecutor
from ff import FF
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8377/web/index.html"
U = f"{BASE}?ns=p{int(time.time())}"; bad = 0
def ok(n, c, more=""):
    global bad; bad += not c; print(("ok   " if c else "FAIL ") + n + ("" if c else f"  [{more}]"), flush=True)
def page(b, s): return b.js("return (window.wrappedJSObject||window).eval(arguments[0])", s)
def text(b): return b.js("return document.getElementById('body').innerText")
def dlg(b): return b.js("const d=document.querySelector('dialog[open]');return d?d.innerText:''")
def press(b, label, inside="#body"):
    if not b.js("const x=[...document.querySelectorAll(arguments[1]+' button')].find(b=>b.textContent.startsWith(arguments[0]));if(x)setTimeout(()=>x.click(),0);return !!x", label, inside): raise SystemExit(f"FAIL no button {label}: {dlg(b) or text(b)}")
    time.sleep(.45)
def pick(b, label): press(b, label, "dialog[open]")
def has(b, s, t=20):
    try: b.wait("document.getElementById('body').innerText.includes(%r)" % s, t); return True
    except TimeoutError: return False
def ready(b, u): b.go("about:blank"); b.go(u); b.wait("document.body.dataset.ready==='1'", 40)
def me(b): b.js("document.getElementById('me').click()"); time.sleep(.3)
def link(b): return page(b, "location.origin+location.pathname+location.search+'#me='+NostrTools.nip19.nsecEncode(Uint8Array.from(localStorage['sk.key'].match(/../g),x=>parseInt(x,16)))")
heads = lambda b: b.js("return [...document.querySelectorAll('#body h2')].some(h=>h.textContent==='Messages')")
key = lambda b: page(b, "localStorage['sk.key']")
with ThreadPoolExecutor(2) as ex: a, b = ex.map(lambda q: FF(*q), [(2864, 450, 850), (2865, 450, 850)])
c = None
try:
    a.go("http://127.0.0.1:8377/tests/test.html") if "127.0.0.1" in BASE else a.go(BASE.rsplit("/", 1)[0] + "/style.css")
    a.js("localStorage.setItem('sk.view',JSON.stringify({center:[77.5836,12.93],zoom:16.5}))"); ready(a, U)
    for _ in range(40):                # the roads take a moment to draw
        page(a, "(()=>{const c=__sk.map.getCanvas();for(let y=200;y<500;y+=7)for(let x=60;x<400;x+=9)if(__sk.map.queryRenderedFeatures([x,y],{layers:['road']}).length){window.PT=[x,y];return}})()")
        if a.js("return !!(window.wrappedJSObject||window).PT"): break
        time.sleep(.5)
    a.click(*a.js("return (window.wrappedJSObject||window).PT")); a.wait("!document.getElementById('sheet').hidden", 10); at = a.js("return location.hash"); title = a.js("return document.querySelector('h1').textContent")
    press(a, "Own this"); pick(a, "Cancel"); time.sleep(1); ok("cancelling the first question claims nothing", "No owner yet" in text(a))
    press(a, "Own this"); pick(a, "I'm new"); ok("claimed", has(a, "You own this")); a.wait("document.querySelector('dialog[open]')", 10); pick(a, "Not now")
    ok("no Message button on my own place", "Message owner" not in text(a))
    me(a); a.js("const i=document.querySelector('#body input');i.value='Asha of 8B';i.dispatchEvent(new Event('change'))")
    ready(b, U + at); has(b, "Owned by"); press(b, "Message owner"); ok("chat opens", has(b, "No messages yet"))
    SECRET = "Can I help with the footpath?"
    def say(x, s): x.js("document.querySelector('#body textarea').value=arguments[0]", s); press(x, "Send")
    say(b, SECRET); pick(b, "I'm new"); ok("message is shown to its sender", has(b, SECRET)); b.wait("document.querySelector('dialog[open]')", 10); pick(b, "Not now")
    try: a.wait("document.querySelector('#me .count')", 20)
    except TimeoutError: pass
    ok("owner sees one unread message", a.js("return document.getElementById('me').textContent") == "My places1", a.js("return document.getElementById('me').textContent"))
    raw = page(b, "JSON.stringify([...__sk.store.values()].filter(r=>r.type==='msg'))"); ok("the public record hides the text, the place and the name", SECRET not in raw and title not in raw and "way/" not in raw and '"box"' in raw, raw[:200])
    press(a, page(b, "Core.autoName(NostrTools.getPublicKey(Uint8Array.from(localStorage['sk.key'].match(/../g),x=>parseInt(x,16))))")); ok("owner reads it", SECRET in text(a)); ok("unread mark clears", not a.js("return !!document.querySelector('#me .count')"))
    say(a, "Yes please, Sunday 9 am"); ok("reply arrives live", has(b, "Sunday 9 am")); say(b, "See you there"); has(a, "See you there")
    order = a.js("return [...document.querySelectorAll('.chat li')].map(l=>l.firstChild.textContent)"); ok("messages are in order", order == [SECRET, "Yes please, Sunday 9 am", "See you there"], order); a.shot(SHOTS + "/s_chat.png")
    # The same account in a browser that has never seen it.
    k = key(a); L = link(a); c = FF(2866, 450, 850); ready(c, U); ck = key(c); c.go("about:blank"); c.go(L); c.wait("document.querySelector('dialog[open]')", 20)
    ok("the secret leaves the address bar", "nsec" not in c.js("return location.href")); pick(c, "Cancel"); ok("cancel keeps the old account", key(c) == ck)
    c.go("about:blank"); c.go(L); c.wait("document.querySelector('dialog[open]')", 20); pick(c, "Continue")
    c.wait("localStorage['sk.key']===%r" % k, 10); time.sleep(5); me(c); ok("private link brings back the place", title in text(c), text(c)[:200]); ok("and the messages", heads(c)); ok("and is not asked again", not page(c, "localStorage['sk.new']||''"))
    c.quit(); c = FF(2867, 450, 850); ready(c, U + at); has(c, "Owned by"); press(c, "Pothole"); press(c, "Report issue"); pick(c, "Use my account")
    c.js("document.querySelector('dialog input').value='junk'"); pick(c, "Continue"); ok("a wrong link is refused", key(c) != k)
    press(c, "Report issue"); pick(c, "Use my account"); c.js("document.querySelector('dialog input').value=arguments[0]", L); pick(c, "Continue")
    ok("the report goes out from the old account, not a new one", has(c, "Current issues (1)") and has(c, "You own this") and key(c) == k, text(c)[:300])
    me(a); time.sleep(1); ok("My places counts the open issue", has(a, "1 open issue"), text(a)[:200])
    # Blocking
    me(b); ok("the chat is listed first", heads(b)); press(b, "Asha of 8B"); press(b, "Block"); pick(b, "Block"); ok("blocking removes the chat", not heads(b))
    print("PEOPLE " + ("FAILED" if bad else "PASSED"))
finally:
    for x in (a, b, c): x and x.quit()
sys.exit(1 if bad else 0)
