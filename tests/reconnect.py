"""Saving must survive connections that died silently, as after a phone sleeps.
Uses a throwaway namespace on the public relays; records expire after a day."""
import sys, time
from ff import FF
b = FF(2862)
def press(label):
    ok = b.js("const x=[...document.querySelectorAll('dialog[open] button,#body button')].find(b=>b.textContent.startsWith(arguments[0]));if(x)setTimeout(()=>x.click(),0);return !!x", label)
    time.sleep(.5); return ok
def toast(t=30):
    end = time.time() + t
    while time.time() < end:
        m = b.js("const t=document.getElementById('toast');return t.hidden?'':t.textContent")
        if m: return m
        time.sleep(.2)
bad = 0
def ok(n, c):
    global bad; bad += not c; print(("ok   " if c else "FAIL ") + n, flush=True)
try:
    b.go("http://127.0.0.1:8377/tests/test.html"); b.js("localStorage.setItem('sk.view',JSON.stringify({center:[77.5836,12.93],zoom:16.5}))")
    b.go("http://127.0.0.1:8377/web/index.html?ns=r%d" % time.time()); b.wait("document.body.dataset.ready==='1'", 40); b.js("localStorage.removeItem('sk.new')")
    # Sockets opened before `cut` swallow everything sent and received.
    b.js("""(window.wrappedJSObject||window).eval(`window.cut=0;window.seen=new WeakMap();window.dropped=0;(()=>{const s=WebSocket.prototype.send;WebSocket.prototype.send=function(d){
      if(!seen.has(this))seen.set(this,performance.now());if(seen.get(this)<cut){dropped++;return}return s.call(this,d)};
      const c=__sk.map.getCanvas();for(let y=200;y<650;y+=7)for(let x=480;x<900;x+=9){if(__sk.map.queryRenderedFeatures([x,y],{layers:['road']}).length){window.PT=[x,y];return}}})()`)""")
    b.click(*b.js("return (window.wrappedJSObject||window).PT")); b.wait("!document.getElementById('sheet').hidden", 10)
    press("Own this"); ok("claim on a live connection: %s" % toast(), b.wait("document.getElementById('body').innerText.includes('You own this')", 10)); time.sleep(5)
    b.js("(window.wrappedJSObject||window).eval('cut=performance.now()')")
    t = time.time(); press("Give up")
    try: b.cmd("WebDriver:AcceptAlert")          # 0.2.0 and older used a browser pop-up
    except RuntimeError: press("Give it up")
    m = toast(); n = b.js("return (window.wrappedJSObject||window).dropped")
    ok("the dead connection was really used (%s sends lost)" % n, n > 0)
    ok("give up on a dead connection: %r after %.0fs" % (m, time.time() - t), m == "Released.")
    # Two saves that overlap on dead connections must both succeed.
    time.sleep(5); b.js("(window.wrappedJSObject||window).eval(\"cut=performance.now();window.TT=[];new MutationObserver(()=>{const t=document.getElementById('toast');if(!t.hidden)TT.push(t.textContent)}).observe(document.getElementById('toast'),{childList:true})\")")
    press("Own this"); time.sleep(1); press("Pothole"); press("Report issue"); time.sleep(12)
    m = b.js("return [...(window.wrappedJSObject||window).TT]"); t = b.js("return document.getElementById('body').innerText")
    ok("two overlapping saves both succeed: %s" % m, "You own this" in t and "Current issues (1)" in t and not any("Could not" in x for x in m))
    print("RECONNECT " + ("FAILED" if bad else "PASSED"))
finally: b.quit()
sys.exit(1 if bad else 0)
