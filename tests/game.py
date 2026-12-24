"""Game mode: off unless asked for, a practice round from start to end, and real problems as monsters."""
import json
from ui import *
os.environ["FF_CALM"] = "1"          # battery saver asks for less motion, and once froze the whole game
a, b = people({"size": PHONE}, {})
foes = lambda x: json.loads(x.page("JSON.stringify(__sk.foes())"))
hud = lambda x: x.js("const h=document.querySelector('#hunt .next');return h?h.textContent:''")
card = lambda x: x.js("const c=document.getElementById('foe');return !c||c.hidden?'':c.innerText")
def watch(x): x.js("const w=window.wrappedJSObject||window;w.errText='';window.addEventListener('error',e=>{w.errText+=e.message+' '+e.lineno+'\\n'});window.addEventListener('unhandledrejection',e=>{w.errText+='promise '+e.reason+'\\n'})")
def fight(x, f):
    x.click(f["x"], f["y"]); x.until("!document.getElementById('foe').hidden", 5)
try:
    ok("off by default", not a.js("return document.querySelector('#game,#hunt')")); a.tap_road(); ok("and roads open as before", a.has("Contact"))
    a.js("history.replaceState(null,'',location.pathname+location.search+'&game=1')"); a.js("location.reload()"); time.sleep(1); a.wait("document.body.dataset.ready==='1'", 45); watch(a)
    ok("a link starts it, with practice monsters", len([f for f in foes(a) if not f["real"]]) == 3, foes(a)); a.js("document.getElementById('close').click()"); time.sleep(1.6); ok("and says so", "3 monsters here" in hud(a), hud(a)); a.shoot("g_start")
    drawn = lambda: a.js("return document.getElementById('game').toDataURL()"); one = drawn(); time.sleep(.3); two = drawn(); time.sleep(.3); ok("they move even where animations are turned off", a.js("return matchMedia('(prefers-reduced-motion: reduce)').matches") and len({one, two, drawn()}) == 3)
    for n in range(3):
        f = next(f for f in foes(a) if not f["real"] and not f["rolling"]); fight(a, f); ok(f"practice monster {n + 1} can be tapped", "Practice" in card(a), card(a))
        if n == 0: time.sleep(.3); a.shoot("g_card")
        a.press("Call the engineer", "#foe"); a.shoot("g_hit%d" % n); a.press("Raise a ticket", "#foe"); a.press("Follow up", "#foe"); a.press("The city fixed it", "#foe"); one = drawn(); time.sleep(.5); ok("the roller drives in", one != drawn() and any(f["rolling"] for f in foes(a))); time.sleep(.4); a.shoot("g_roll%d" % n); time.sleep(.5); a.shoot("g_flat%d" % n); time.sleep(3.4)
    ok("the round ends", "All three are gone" in card(a), card(a)); a.shoot("g_end"); ok("nothing was reported", a.page("__sk.records.size") == 0, a.page("__sk.records.size")); a.press("Got it", "#foe")
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); b.load(at); b.press("Garbage"); b.press("Report issue"); a.has("Current issues (1)"); time.sleep(1); real = [f for f in foes(a) if f["real"]]
    ok("a real report becomes a monster", len(real) == 1 and real[0]["kind"] == "rat" and real[0]["hp"] == 10, foes(a)); a.shoot("g_real")
    a.press("Ticket raised?"); a.fill("T-1"); a.choose("Save"); a.has("Ticket raised: T-1"); time.sleep(.3); f = foes(a)[0]; ok("a ticket hurts it, in plain view", f["hp"] == 7 and 0 < f["x"] < 450 and 60 < f["y"] < 215, f); a.shoot("g_ticket")
    a.press("Mark as resolved"); a.has("Resolved (1)"); time.sleep(.9); ok("a fix brings the roller", foes(a) and foes(a)[0]["rolling"], foes(a)); a.shoot("g_fixed"); time.sleep(4.5); ok("and then it is gone", foes(a) == [], foes(a))
    a.press("Broken footpath"); a.press("Report issue"); time.sleep(1.5); a.js("document.getElementById('close').click()"); time.sleep(.6); f = foes(a)[0]; fight(a, f); ok("a real one asks for a fight", "Only a real fix" in card(a), card(a)); a.press("Fight it", "#foe"); ok("which opens its road", a.has("Current issues (1)"))
    a.js("document.getElementById('close').click()"); a.js("document.querySelector('#hunt .exit').click()"); time.sleep(.3); ok("Exit game removes it", not a.js("return document.querySelector('#game,#hunt,#foe')")); a.load(); ok("and it stays off", not a.js("return document.querySelector('#game,#hunt')"))
    a.me(); a.press("Turn on game mode"); ok("My places can start it again", a.until("document.querySelector('#hunt')", 5))
    e = a.js("return (window.wrappedJSObject||window).errText||''"); ok("no script errors", not e, e)
finally: finish("GAME", a, b)
sys.exit(bool(failures))
