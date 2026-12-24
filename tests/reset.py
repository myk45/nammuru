"""A reset gives the device a new account and deletes what the old one posted, records and photos."""
from ui import *
a, b = people({}, {"size": PHONE})
try:
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); a.report("Pothole"); a.has("Current issues (1)")
    b.load(at); b.has("Current issues (1)"); b.press("Own this") if b.has("No owner yet", 1) else None
    old, theirs = a.key(), b.key(); who = lambda k: a.page("NostrTools.getPublicKey(Uint8Array.from('%s'.match(/../g),x=>parseInt(x,16)))" % k); mine = who(old)
    posted = lambda: [e for r in RELAYS for e in r.events.values() if e["pubkey"] == mine and e["kind"] == 30078 and e["content"]]
    ok("there is something to delete", len(posted()) >= 4 and len(SERVER.photos) == 1, (len(posted()), len(SERVER.photos)))
    a.js("localStorage.removeItem('sk.reset')"); a.load(at)      # as after an update from an older version
    ok("the device has a new account", a.key() != old and len(a.key()) == 64); ok("it says so", "started fresh" in a.toast(), a.toast())
    ok("everything is deleted", a.until("!localStorage['sk.wipe']", 30) and not posted() and not SERVER.photos, (len(posted()), len(SERVER.photos)))
    c = App(PHONE); c.load(at); ok("others see nothing of it", c.has("No owner yet") and "Current issues" not in c.text(), c.text()); c.quit()
    now_ = a.key(); a.load(at); ok("it happens only once", a.key() == now_); a.press("Own this"); ok("a new account is asked about itself first", bool(a.box())); a.js("localStorage.removeItem('sk.new')"); a.load(at); a.press("Own this"); ok("the new account works", a.has("You own this")); ok("other people keep theirs", b.key() == theirs)
finally: finish("RESET", a, b)
sys.exit(bool(failures))
