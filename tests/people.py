"""Messages between two people, then the same account in a fresh browser, as in incognito."""
from ui import *
a, b = people({"new": True}, {"new": True, "size": PHONE}); c = None
heads = lambda x: x.js("return [...document.querySelectorAll('#body h2')].some(h=>h.textContent==='Messages')")
def say(x, s): x.js("document.querySelector('#body textarea').value=arguments[0]", s); x.press("Send")
try:
    at = a.tap_road(); title = a.js("return document.querySelector('h1').textContent")
    a.press("Own this"); time.sleep(.3); ok("a new browser is asked first", "used Streetkeeper before" in a.box(), a.box()); a.choose("Cancel"); time.sleep(.5); ok("cancelling claims nothing", "No owner yet" in a.text())
    a.press("Own this"); time.sleep(.3); a.choose("I'm new"); ok("claimed", a.has("You own this")); a.wait("document.querySelector('dialog[open]')", 10); ok("the private link is offered once", "private link" in a.box()); time.sleep(.3); a.choose("Not now")
    ok("no Message button on my own place", "Message owner" not in a.text())
    a.me(); a.js("const i=document.querySelector('#body input');i.value='Asha of 8B';i.dispatchEvent(new Event('change'))")
    b.load(at); b.has("Owned by"); b.press("Message owner"); ok("chat opens", b.has("No messages yet"))
    SECRET = "Can I help with the footpath?"
    say(b, SECRET); time.sleep(.3); b.choose("I'm new"); ok("the sender sees the message", b.has(SECRET)); b.wait("document.querySelector('dialog[open]')", 10); time.sleep(.3); b.choose("Not now")
    ok("the owner sees one unread message", a.until("(document.querySelector('#me .count')||{}).textContent==='1'"))
    raw = b.page("JSON.stringify([...__sk.records.values()].filter(r=>r.type==='msg'))"); ok("the public record hides text, place and name", '"box"' in raw and not any(s in raw for s in (SECRET, title, "way/")), raw)
    a.press(b.auto_name()); ok("the owner reads it", a.has(SECRET)); ok("the unread mark clears", a.until("!document.querySelector('#me .count')", 5))
    say(a, "Yes please, Sunday 9 am"); ok("a reply arrives live", b.has("Sunday 9 am")); say(b, "See you there"); a.has("See you there")
    order = a.js("return [...document.querySelectorAll('.chat li')].map(l=>l.firstChild.textContent)"); ok("messages are in order", order == [SECRET, "Yes please, Sunday 9 am", "See you there"], order); a.shoot("s_chat")
    ok("a chosen name is shown with the key's own name", b.has(f"({a.auto_name()})"), b.text()[:100])
    # The same account in a browser that has never seen it.
    k, link = a.key(), a.link(); c = App(PHONE, new=True); mine = c.key(); c.go("about:blank"); c.go(link); c.wait("document.querySelector('dialog[open]')", 20)
    ok("the secret leaves the address bar", "nsec" not in c.js("return location.href")); ok("the box names the incoming account", a.auto_name() in c.box(), c.box()); time.sleep(.3); c.choose("Cancel"); ok("cancel keeps the account", c.key() == mine)
    c.go("about:blank"); c.go(link); c.wait("document.querySelector('dialog[open]')", 20); time.sleep(.3); c.choose("Continue"); c.until("localStorage['sk.key']===%r" % k); c.until("document.getElementById('toast').textContent.startsWith('Welcome back')", 10)
    c.me(); ok("the private link brings back the place", c.has(title), c.text()); ok("and the messages", c.until("[...document.querySelectorAll('#body h2')].some(h=>h.textContent==='Messages')", 10))
    c.press("Switch to"); ok("the earlier account is not lost", c.until("localStorage['sk.key']===%r" % mine)); c.quit()
    c = App(PHONE, new=True); c.load(at); c.has("Owned by"); c.press("Pothole"); c.press("Report issue"); time.sleep(.3); c.choose("Use my account"); time.sleep(.3)
    c.fill("junk"); time.sleep(.2); c.choose("Continue"); ok("a wrong link is refused", c.key() != k)
    c.press("Report issue"); time.sleep(.3); c.choose("Use my account"); time.sleep(.3); c.fill(link); time.sleep(.2); c.choose("Continue")
    ok("the report goes out from the old account", c.has("Current issues (1)") and c.has("You own this") and c.key() == k, c.text())
    a.me(); ok("My places counts the open issue", a.has("1 open issue"), a.text())
    b.me(); ok("the chat is listed", heads(b)); b.press("Asha of 8B"); b.press("Block"); time.sleep(.3); b.choose("Block"); time.sleep(.5); ok("blocking removes the chat", not heads(b))
finally: finish("PEOPLE", a, b, c)
sys.exit(bool(failures))
