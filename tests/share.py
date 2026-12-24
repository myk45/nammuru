"""Two people: one owns a road, the other reports on it, and each sees the other's changes live."""
import os
from ui import *
a, b = people({}, {"size": PHONE})
try:
    at = a.tap_road(); t = a.text()
    ok("a free road shows its status and contacts", all(s in t for s in ("No owner yet", "MLA", "ngineer", "Ward ")), t)
    hrefs = a.js("return [...document.querySelectorAll('#body a.act')].map(x=>x.getAttribute('href'))")
    ok("call, WhatsApp, SMS and email links", all(any(h.startswith(p) for h in hrefs) for p in ("tel:+91", "https://wa.me/91", "sms:+91", "mailto:")), hrefs)
    own = lambda x: x.page("JSON.stringify(__sk.map.queryRenderedFeatures({layers:['sel-case']}).map(f=>f.properties.own))")
    a.until("(window.wrappedJSObject||window).__sk.map.queryRenderedFeatures({layers:['sel-case']}).length", 5); ok("it is highlighted as free", own(a).startswith("[0"), own(a)); a.shoot("s_desktop")
    b.load(at); ok("a shared link opens the same place", b.until("!document.getElementById('sheet').hidden", 15) and b.js("return document.querySelector('h1').textContent") == a.js("return document.querySelector('h1').textContent"))
    b.press("Own this"); ok("others see the owner live", a.has("Owned by") and a.has("No current issues")); ok("no issues scores 10", a.score() == "10", a.score())
    a.press("Take photo"); ok("the camera opens on a computer", a.until("(document.querySelector('dialog video')||{}).videoWidth>0")); time.sleep(.4); a.shoot("s_camera")
    a.press("Cancel", "dialog[open]"); time.sleep(.4); ok("cancelling adds nothing", "Take photo" in a.text())
    a.press("Take photo"); a.until("(document.querySelector('dialog video')||{}).videoWidth>0"); time.sleep(.4); a.choose("Take photo"); ok("a camera photo is added", a.has("Photo added", 45) and a.js("return document.querySelector('.shot img').naturalWidth>0"))
    a.press("Remove"); a.has("Take photo")
    a.press("Pothole"); a.press("Garbage"); a.photo(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "road.jpg"))
    ok("photo uploads", a.has("Photo added", 45)); messages = [h for h in a.js("return [...document.querySelectorAll('#body a.act')].map(x=>x.getAttribute('href'))") if not h.startswith("tel:")]
    ok("every message carries the photo and the problem", messages and all("Photo%3A%20http" in h and "Pothole" in h for h in messages))
    a.press("Report issue"); ok("the report reaches the owner", b.has("Current issues (1)") and "Pothole, Garbage" in b.text()); ok("the score falls to 5", b.score() == "5", b.score())
    b.js("document.querySelector('.thumb').scrollIntoView({block:'center'})"); ok("the owner sees the photo", b.until("document.querySelector('.thumb img').naturalWidth>0"))
    photo = b.js("return document.querySelector('.thumb img').src")
    status = "const d=arguments[1],i=new Image();i.referrerPolicy='no-referrer';i.onload=()=>d(200);i.onerror=()=>d(0);i.src=arguments[0]+'?fresh='+Date.now()"      # as the app shows it, past the browser's own copy
    a.press("Remove"); time.sleep(2); ok("removing the draft photo keeps the published one", a.cmd("WebDriver:ExecuteAsyncScript", {"script": status, "args": [photo], "sandbox": None})["value"] == 200)
    ok("status says reported", "Status: 1 reported, no ticket yet" in b.text(), b.text()[:200])
    b.press("Ticket raised?"); b.fill("GBA-4471"); time.sleep(.3); b.choose("Save"); ok("the ticket number reaches the reporter", a.has("Ticket raised: GBA-4471") and "Status: 1 ticket raised" in a.text()); b.shoot("s_ticket")
    b.resolve(); ok("resolving clears it for everyone", a.has("No current issues") and "Resolved (1)" in a.text() and a.score() == "10")
    a.load(at); a.has("No current issues"); a.report("Streetlight"); b.has("Current issues (1)")
    b.press("Flag"); time.sleep(.3); b.choose("Flag it"); ok("flagging hides it for the flagger only", b.has("No current issues") and "Current issues (1)" in a.text())
    a.press("Delete"); time.sleep(.3); a.choose("Delete report"); ok("the author can delete a report", a.has("No current issues"))
    b.load(at); ok("ownership survives a reload", b.has("You own this"))
    b.press("Give up"); time.sleep(.3); b.choose("Cancel"); time.sleep(.5); ok("cancel keeps the road", "You own this" in b.text())
    b.press("Give up"); time.sleep(.3); b.choose("Give it up"); ok("giving it up reaches the other person", a.has("No owner yet"))
    # Leave no sample photo behind on the public hosts. It was posted from a's account.
    sha = photo.split("/")[-1][:64]
    token = a.page("""btoa(JSON.stringify(NostrTools.finalizeEvent(JSON.parse(JSON.stringify({kind:24242,created_at:Math.floor(Date.now()/1000)-5,content:'delete',
      tags:[['t','delete'],['x','%s'],['expiration',''+Math.floor(Date.now()/1000+600)]]})),Uint8Array.from(localStorage['sk.key'].match(/../g),b=>parseInt(b,16)))))""" % sha)
    a.page("""(async()=>{const c=__sk.core;window.cleaned=(await Promise.allSettled(c.HOSTS.map(h=>fetch(c.PHOTO_SCHEME+h+'/%s',{method:'DELETE',headers:{Authorization:'Nostr %s'},signal:AbortSignal.timeout(12000)})
      .then(r=>r.status)))).map(r=>r.value||'no answer').join()})();0""" % (sha, token))
    cleaned = a.wait("(window.wrappedJSObject||window).cleaned", 20); ok("the sample photo is deleted again", "20" in cleaned, cleaned); print("     hosts answered:", cleaned)
finally: finish("SHARE", a, b)
sys.exit(bool(failures))
