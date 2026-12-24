"""Every report and fix needs a photo, and what the photo check says is shown. The test plays the checker: its key is known here."""
import os
os.environ["PHOTO_CHECK"] = "true"      # test the check even while it is switched off
from ui import *
a, b = people({}, {"size": PHONE})
def verdict(x, kind, answer, key="0" * 63 + "1"):
    """Publish a check for the newest report or fix, as tools/check_photos.mjs does."""
    x.page("""(()=>{const T=NostrTools,ns='streetkeeper-%s',r=[...__sk.records.values()].filter(r=>r.type==='%s').sort((a,b)=>b.at-a.at)[0],
      e=T.finalizeEvent(JSON.parse(JSON.stringify({kind:30078,created_at:Math.floor(Date.now()/1000),tags:[['d',ns+':check:'+r.id],['t',ns],['g',__sk.core.geohash(r.lat,r.lon,4)]],
      content:JSON.stringify({v:2,type:'check',place:r.place,lat:r.lat,lon:r.lon,ref:r.id,verdict:'%s'})})),Uint8Array.from('%s'.match(/../g),h=>parseInt(h,16)));
      window.wrappedJSObject?0:0;for(const u of %s){const w=new WebSocket(u);w.onopen=()=>w.send(JSON.stringify(['EVENT',e]))}})();0""" % (NS, kind, answer, key, str([r.url for r in RELAYS])))
blocked = lambda x: x.js("return [...document.querySelectorAll('#body button')].find(b=>b.textContent==='Report issue').disabled")
try:
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); b.load(at); b.has("Owned by"); b.press("Pothole")
    ok("no report without a photo", blocked(b) and "A photo is needed" in b.text()); b.photo(PHOTO); b.has("Photo added"); ok("a photo unlocks it", not blocked(b)); b.press("Pothole")
    b.press("Report issue"); ok("a photo alone does not say what is wrong", b.until("document.getElementById('toast').textContent.includes('Pick the problem')", 5)); b.press("Pothole"); b.press("Report issue")
    ok("a new report waits for its check", a.has("Processing photo")); verdict(a, "update", "yes", "0" * 63 + "2"); time.sleep(1); ok("a stranger cannot approve it", "Processing photo" in a.text())
    verdict(a, "update", "no"); ok("a wrong photo is marked", a.has("Photo doesn't match") and b.has("Photo doesn't match") and "Current issues (1)" in a.text(), a.text()); time.sleep(1.1); verdict(a, "update", "yes"); ok("a verified one has a check mark", a.has("Photo verified") and a.js("return !!document.querySelector('.photo.yes svg')")); a.shoot("p_yes")
    b.press("Mark as resolved"); b.until("document.querySelector('dialog[open] input[type=file]')", 5); shut = lambda: b.js("return document.querySelector('dialog[open] button[type=submit]').disabled")
    ok("no fix without a photo", shut()); b.photo(PHOTO, "dialog[open]"); ok("before and after are shown", b.until("document.querySelectorAll('.proof img').length===2&&!document.querySelector('dialog[open] button[type=submit]').disabled", 15)); time.sleep(.3); b.shoot("p_fix"); b.choose("Mark as resolved")
    ok("the author's fix waits", a.has("Waiting for the photo check") and "Current issues (1)" in a.text() and "Confirm the fix" in a.text() and "Confirm the fix" not in b.text(), a.text()); a.shoot("p_wait")
    verdict(a, "fixed", "unsure"); ok("an unclear one is left to the owner", a.has("Photo unclear") and "Waiting for the owner to confirm" in a.text() and "Confirm the fix" in a.text(), a.text()); time.sleep(1.1)
    verdict(a, "fixed", "no"); ok("a fix that does not show is refused", a.has("photo doesn't show it") and "Current issues (1)" in a.text() and "Confirm the fix" not in a.text(), a.text())
    time.sleep(1.1); verdict(a, "fixed", "yes"); ok("one that does closes it", a.has("No current issues") and b.has("Resolved (1)") and a.score() == "10", a.text()); a.press("History"); ok("the history shows both photos", a.until("document.querySelectorAll('.evidence').length===2", 5) and a.has("Marked as resolved")); a.shoot("p_history"); a.press("Back to")
    b.load(at); b.report("Garbage"); a.has("Current issues (1)"); b.resolve(); a.press("Confirm the fix"); ok("the owner can confirm at once", b.has("No current issues") and "Resolved (2)" in b.text(), b.text())
    b.load(at); b.report("Streetlight"); a.has("Current issues (1)"); a.resolve(); ok("the owner's own fix counts at once", b.has("No current issues")); time.sleep(1.1); verdict(b, "fixed", "no"); ok("until the check refuses it", b.has("Current issues (1)") and a.has("photo doesn't show it"), b.text())
finally: finish("PHOTOS", a, b)
sys.exit(bool(failures))
