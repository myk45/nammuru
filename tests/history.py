"""Regression tests for defects found in review: busy areas, merged roads, double posting, late tiles."""
import json
from ui import *
a, b = people({}, {"size": PHONE})
def seed(browser, script):
    """Sign events in the page, then hand them straight to the relays."""
    for e in json.loads(browser.page("JSON.stringify((()=>{const T=NostrTools,ns='streetkeeper-%s',now=Math.floor(Date.now()/1000),sign=(e,k)=>T.finalizeEvent(JSON.parse(JSON.stringify(e)),k);%s})())" % (NS, script))):
        for r in RELAYS: r.put(e)
try:
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); time.sleep(1.2)
    seed(a, """const sk=T.generateSecretKey(),lat=%f,lon=%f;return Array.from({length:700},(_,i)=>sign({kind:30078,created_at:now+1+(i%%50),
      tags:[['d',ns+':upd:way/9:'+i],['t',ns],['g',__sk.core.geohash(lat,lon,4)]],content:JSON.stringify({v:2,type:'update',place:'way/9',lat,lon,issues:['Garbage'],text:''+i})},sk))""" % (ROAD[1], ROAD[0]))
    fresh = App(PHONE); fresh.load(at); ok("700 newer reports do not hide an older claim", fresh.has("Owned by"), fresh.text())
    ok("and all of them are read", fresh.page_until("[...__sk.records.values()].filter(r=>r.place==='way/9').length===700", 30)); fresh.quit()
    # One relay sends a copy with a broken signature; the good copy from the other must still count.
    forged = """const sk=T.generateSecretKey(),e=sign({kind:30078,created_at:now-50,tags:[['d',ns+':own:way/77'],['t',ns],['g',__sk.core.geohash(%f,%f,4)]],content:JSON.stringify({type:'own',place:'way/77',lat:%f,lon:%f})},sk);return [e]""" % (ROAD[1], ROAD[0], ROAD[1], ROAD[0])
    good = json.loads(a.page("JSON.stringify((()=>{const T=NostrTools,ns='streetkeeper-%s',now=Math.floor(Date.now()/1000),sign=(e,k)=>T.finalizeEvent(JSON.parse(JSON.stringify(e)),k);%s})())" % (NS, forged)))[0]
    RELAYS[0].put({**good, "sig": "0" * 128}); time.sleep(.7); ok("a broken copy is refused", not a.page("__sk.owned.has('way/77')")); RELAYS[1].put(good); ok("and does not hide the good one", a.page_until("__sk.owned.has('way/77')", 5))
    # A claim on one piece of a merged road.
    piece, whole, title = json.loads(a.page("""(()=>{const s=__sk,ids=new Set(s.map.querySourceFeatures('places').map(f=>f.properties.id));for(const id of ids){const p=s.places.find(id);if(!p||p.kind!=='road'||s.owned.has(id))continue;const q=s.places.pieces(p);if(q.length>1)return JSON.stringify([q[q.length-1],`#${p.id}@${p.lat},${p.lon}`,p.title])}})()"""))
    seed(a, """const id='%s',p=__sk.places.find(id),sk=Uint8Array.from(localStorage['sk.key'].match(/../g),x=>parseInt(x,16));return [sign({kind:30078,created_at:now-100,
      tags:[['d',ns+':own:'+id],['t',ns],['g',__sk.core.geohash(p.lat,p.lon,4)]],content:JSON.stringify({type:'own',place:id,title:p.title,lat:p.lat,lon:p.lon})},sk)]""" % piece)
    a.load(whole); ok("a claim on a piece counts for the whole road", a.has("You own this"), a.text()); a.press("Give up"); time.sleep(.3); a.choose("Give it up"); ok("and can be given up", a.has("No owner yet"), a.text())
    # Resolve someone's report, give up, own again: it stays resolved.
    b.load(at); b.has("Owned by"); b.press("Pothole"); b.press("Report issue"); b.has("Reported"); a.load(at); a.has("Current issues (1)"); a.press("Mark as resolved"); a.has("Resolved (1)"); time.sleep(1.2)
    a.press("Give up"); time.sleep(.3); a.choose("Give it up"); a.has("No owner yet"); time.sleep(1.2); a.press("Own this"); a.has("You own this"); time.sleep(.5); ok("a fix survives owning again", b.has("You own this", 1) is False and "No current issues" in b.text(), b.text())
    # Typing, drafts and focus.
    b.js("const t=document.querySelector('#body textarea');t.focus();t.value='deep hole';t.dispatchEvent(new Event('input'))"); a.press("Garbage"); a.press("Report issue"); time.sleep(1.5)
    ok("incoming records do not wipe what I type", b.js("return document.activeElement.value") == "deep hole"); b.js("document.activeElement.blur()"); ok("and show once I stop", b.has("Current issues (1)"))
    b.js("[...document.querySelectorAll('#body a.act')][0].focus()"); a.press("Mark as resolved"); b.has("No current issues"); ok("focus survives a redraw", b.js("return document.activeElement.textContent") == "Call", b.js("return document.activeElement.tagName"))
    b.js("location.hash=arguments[0]", whole); ok("a place link works in an open page", b.until("document.querySelector('h1').textContent===%r" % title)); b.js("location.hash=arguments[0]", at); time.sleep(1.5); ok("a draft is kept while I look elsewhere", b.js("return document.querySelector('#body textarea').value") == "deep hole")
    # Post while the relays are slow, and press twice.
    n = lambda: int(b.page("[...__sk.records.values()].filter(r=>r.type==='update'&&r.text==='deep hole').length")); b.page("WebSocket.prototype.__send=WebSocket.prototype.send;WebSocket.prototype.send=function(d){d.startsWith('[\"EVENT')?setTimeout(()=>this.__send(d),1500):this.__send(d)};0")
    b.press("Report issue"); a.press("Garbage"); a.press("Report issue"); time.sleep(.6); ok("the button stays blocked while saving", b.js("return [...document.querySelectorAll('#body button')].filter(x=>/^(Saving|Report issue)/.test(x.textContent)).every(x=>x.disabled)")); b.has("Reported"); time.sleep(2); ok("one report is posted", n() == 1, n())
finally: finish("HISTORY", a, b)
sys.exit(bool(failures))
