"""Votes on contacts and the ward screen."""
import json
from ui import *
a, b = people({}, {"size": PHONE})
hrefs = lambda x: " ".join(x.js("return [...document.querySelectorAll('#body a.act')].map(x=>x.getAttribute('href').split('?')[0])"))
badges = lambda x: x.js("return [...document.querySelectorAll('.badge')].map(b=>b.textContent)")
try:
    ok("ward borders show before anything is tapped", a.page_until("__sk.map.querySourceFeatures('wards').length>0", 10))
    ok("every ward has its name", a.page("(()=>{const n=__sk.map.getSource('ward-names').serialize().data.features.map(f=>f.properties.name);return n.length>300&&n.every(x=>/^\\d+ \\S/.test(x))})()"))
    at = a.tap_road(); b.load(at)
    ok("the ward has its own engineer, and at most three people are listed", "Ward engineer" in a.text() and "ivision engineer" in a.text() and len(badges(a)) == 3, a.text())
    roles = a.js("return [...document.querySelectorAll('.person .sub')].map(x=>x.textContent).filter(t=>/engineer|Corporator|MLA/.test(t))")
    ok("the vacant corporator seat is shown just before the MLA", roles[-2:] == ["Corporator", "MLA"] and len(roles) == 4 and "No corporator" in a.text(), roles)
    call = a.js("const x=document.querySelector('.vacant a');return [x.textContent,x.getAttribute('href')]"); ok("it offers the ward's own corporation", call == ["Call South corporation", "tel:+919480685704"], call)
    ok("every contact starts unverified", len(badges(a)) >= 2 and set(badges(a)) == {"Unverified"}, badges(a))
    b.press("Unverified"); time.sleep(.3); b.choose("Yes"); ok("a yes shows a check mark to others", a.until("document.querySelectorAll('.badge.yes svg').length===1"))
    b.press("Verified"); time.sleep(.3); b.choose("No"); ok("a changed answer replaces the first", a.until("!document.querySelector('.badge.yes')"))
    # Not even an owner can change who people call.
    before = hrefs(a); a.press("Own this"); a.has("You own this"); ok("an owner cannot edit a contact", "Edit contact" not in a.text() and hrefs(a) == before, a.text())
    # Reporting a wrong contact: private, and it changes nothing by itself.
    b.press("Wrong contact?"); b.box(); b.choose("The number does not work"); b.until("document.querySelectorAll('dialog[open] input').length===4"); b.shoot("s_wrong")
    b.fill("Right Name", "98111 22233", "", "GBA website"); b.choose("Send report"); ok("anyone can report a wrong contact", b.until("document.getElementById('toast').textContent.includes('We will check it')"), b.toast())
    ok("a report changes no contact", hrefs(b) == before and hrefs(a) == before)
    if not LIVE:
        sent = [e for e in RELAYS[0].events.values() if ":wrong:" in str(e["tags"])]
        ok("the report is encrypted", len(sent) == 1 and not any(s in str(sent) for s in ("98111", "Right Name", "does not work")), sent)
        old = a.js("return document.querySelector('#body a.act').getAttribute('href')")[5:]
        SERVER.rules["/web/corrections.json"] = [(r"(?s)^.*$", json.dumps({old: {"name": "Checked Person", "phone": "+919811122244", "checked": "2026-12-23", "source": "https://example.in/list"}}))]
        a.load(at); ok("a checked correction reaches everyone", a.has("Checked Person") and a.has("Checked 23 Dec 2026") and "tel:+919811122244" in hrefs(a) and "tel:+" + old not in hrefs(a), a.text()); a.shoot("s_checked")
        del SERVER.rules["/web/corrections.json"]; a.load(at); a.has("Contact")
    # Wards.
    ok("ward borders are drawn", a.page("__sk.map.queryRenderedFeatures({layers:['ward']}).length>0||__sk.map.querySourceFeatures('ward').length>0"))
    b.press("Garbage"); b.press("Report issue"); a.has("Current issues (1)"); a.press("Ward "); ok("the ward screen shows an average", a.has("Ward score") and a.score() == "8", a.text())
    facts = a.js("return [...document.querySelectorAll('.facts b')].map(x=>x.textContent)"); ok("and counts", facts == ["1", "0", "0", "1"], facts); time.sleep(1); a.shoot("s_ward")
    ok("the ward screen says the seat is vacant", "Corporator: seat vacant" in a.text() and "since 2015" in a.text(), a.text())
    ok("pending issues are listed", "Pending issues (1)" in a.text() and "no ticket yet" in a.js("return document.querySelector('.pending').innerText"), a.text())
    if LIVE:                         # ward names need the real map's font
        b.js("document.getElementById('close').click()"); b.page("__sk.map.jumpTo({zoom:13});0"); b.page_until("__sk.map.queryRenderedFeatures({layers:['ward-names']}).length>0", 20); time.sleep(1.5)
        x, y = eval(b.page("(()=>{const m=__sk.map;for(let y=120;y<500;y+=6)for(let x=60;x<400;x+=6)if(m.queryRenderedFeatures([x,y],{layers:['ward-names']}).length)return JSON.stringify([x,y])})()"))
        b.click(x, y); ok("tapping a ward's name opens it", b.has("Ward score")); b.load(at)
    a.press(b.js("return document.querySelector('h1').textContent"), "#body .list:not(.pending)"); ok("a place opens from the ward", a.has("Current issues (1)"))
    # A ward nobody has touched must not look perfect.
    empty = b.page("(()=>{const w=__sk.places.wardShapes('bengaluru')[0].box;return JSON.stringify([(w[0]+w[2])/2,(w[1]+w[3])/2])})()"); b.js("document.getElementById('close').click()")
    b.page("__sk.map.jumpTo({center:%s,zoom:16.5});0" % empty); time.sleep(1.5); b.tap_road(); b.press("Ward "); ok("an untouched ward has no score", b.has("Nobody owns a place here yet") and b.score() == "NA" and "No pending issues" in b.text(), b.text())
finally: finish("CONTACTS", a, b)
sys.exit(bool(failures))
