"""With photo checking switched off, photos are still needed, nothing waits for a check, and earlier results are ignored."""
import os
os.environ["PHOTO_CHECK"] = "false"
from ui import *
a, b = people({}, {"size": PHONE}); labels = ("Processing photo", "Photo verified", "Photo doesn't match", "Photo unclear")
try:
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); b.load(at); b.has("Owned by"); b.press("Pothole")
    ok("a report still needs a photo", b.js("return [...document.querySelectorAll('#body button')].find(x=>x.textContent==='Report issue').disabled")); b.press("Pothole")
    b.report("Pothole"); ok("the report shows no photo label", a.has("Current issues (1)") and not any(x in a.text() for x in labels), a.text())
    b.press("Mark as resolved"); b.until("document.querySelector('dialog[open] input[type=file]')", 5); ok("a fix still needs a photo", b.js("return document.querySelector('dialog[open] button[type=submit]').disabled")); b.press("Cancel", "dialog[open]"); time.sleep(.3)
    b.resolve(); ok("the reporter's fix closes it at once", a.has("No current issues") and b.has("Resolved (1)") and not any(x in b.text() for x in labels), a.text())
    a.page("""(()=>{const T=NostrTools,ns='streetkeeper-%s',r=[...__sk.records.values()].find(r=>r.type==='fixed'),e=T.finalizeEvent(JSON.parse(JSON.stringify({kind:30078,created_at:Math.floor(Date.now()/1000),tags:[['d',ns+':check:'+r.id],['t',ns],['g',__sk.core.geohash(r.lat,r.lon,4)]],
      content:JSON.stringify({v:2,type:'check',place:r.place,lat:r.lat,lon:r.lon,ref:r.id,verdict:'no'})})),Uint8Array.from('%s'.match(/../g),h=>parseInt(h,16)));for(const u of %s){const w=new WebSocket(u);w.onopen=()=>w.send(JSON.stringify(['EVENT',e]))}})();0""" % (NS, "0" * 63 + "1", str([r.url for r in RELAYS])))
    ok("a check result arrives", a.page_until("[...__sk.records.values()].some(r=>r.type==='check')", 10)); time.sleep(.5); ok("and changes nothing", "No current issues" in a.text() and not any(x in a.text() for x in labels), a.text())
finally: finish("NOCHECK", a, b)
sys.exit(bool(failures))
