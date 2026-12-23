"""Saving must survive connections that died silently, as after a phone sleeps."""
from ui import *
b = App()
CUT = """window.cut=0;window.seenAt=new WeakMap();window.dropped=0;window.toasts=[];(()=>{const s=WebSocket.prototype.send;WebSocket.prototype.send=function(d){
  if(!seenAt.has(this))seenAt.set(this,performance.now());if(seenAt.get(this)<cut){dropped++;return}return s.call(this,d)};
  const t=document.getElementById('toast');new MutationObserver(()=>{if(!t.hidden)toasts.push(t.textContent)}).observe(t,{childList:true})})();0"""
said = lambda: b.page("JSON.stringify(toasts)")
def cut(): b.page("cut=performance.now();dropped=0;toasts.length=0;0")
try:
    b.page(CUT); b.tap_road(); b.press("Own this"); ok("claim on a live connection", b.has("You own this")); time.sleep(4)
    cut(); b.press("Give up"); time.sleep(.3); b.choose("Give it up"); ok("give up on a dead connection", b.has("No owner yet") and "Released." in said(), said()); ok("the dead connection was really used", b.page("dropped") > 0)
    time.sleep(1); cut(); b.press("Own this"); time.sleep(1); b.press("Pothole"); b.press("Report issue"); ok("two overlapping saves both succeed", b.has("You own this") and b.has("Current issues (1)") and "Could not" not in said(), said())
    for r in RELAYS:                 # close every connection from the other side
        with r.lock: hs = {h for h, _ in r.subs}
        for h in hs: h.connection.shutdown(2)
    time.sleep(.5); deadline = time.time() + 12
    while time.time() < deadline and not all(r.subs for r in RELAYS): time.sleep(.3)
    ok("dropped connections come back and follow the same records", all(r.subs for r in RELAYS))
finally: finish("RECONNECT", b)
sys.exit(bool(failures))
