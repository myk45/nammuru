"""Fun mode: off by default, never in the way, and gone again when turned off."""
from ui import *
a = App(PHONE)
scene = lambda k, t=6: bool(a.until("document.querySelector('.scene.%s')" % k, t))
def clear(): a.until("!document.querySelector('.scene')", 12)
try:
    a.tap_road(); ok("nothing fun shows by default", not a.js("return document.querySelector('.mood,.scene,.badges')"))
    a.me(); a.press("Turn on fun mode"); ok("badges appear, none earned", a.has("Silk Board Patience") and not a.js("return document.querySelector('.badges .got')")); a.shoot("f_shelf0")
    a.load(); a.tap_road(); a.press("Own this"); ok("claiming paints a kerb", a.until("document.querySelector('.kerb')", 6)); time.sleep(.45); a.shoot("f_kerb")
    ok("the first badge is celebrated", scene("award")); time.sleep(1); a.shoot("f_badge"); clear(); ok("a cared-for road is happy", a.until("document.querySelector('.mood.happy')"))
    a.shoot("f_happy"); a.press("Pothole"); a.press("Open drain"); a.press("Report issue"); ok("a report plays the auto", scene("report")); time.sleep(.95); a.shoot("f_report")
    a.js("document.getElementById('sheet').scrollTop=0"); ok("a scene takes no taps", a.js("const r=document.querySelector('.scene').getBoundingClientRect();return !document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).closest('.scene')")); clear()
    ok("two problems hurt the road", a.until("document.querySelector('.mood.hurt')"), a.text()); a.js("document.getElementById('sheet').scrollTop=0"); a.shoot("f_hurt")
    a.press("Ticket raised?"); a.fill("SAMPLE-1"); a.choose("Save"); ok("a ticket gets a stamp", scene("ticket")); time.sleep(.8); a.shoot("f_ticket"); clear()
    a.press("Mark as resolved"); ok("a fix brings the roller", scene("fixed")); ok("with the score going up", "4 \u2192 10" in a.js("return document.querySelector('.scene b').textContent")); time.sleep(.55); a.shoot("f_fix1"); time.sleep(1.2); a.shoot("f_fix2"); clear(); ok("the road is happy again", a.until("document.querySelector('.mood.happy')"))
    a.me(); ok("one badge is earned", a.js("return document.querySelectorAll('.badges .got').length") == 1); a.shoot("f_shelf"); a.press("Turn off fun mode"); ok("it can be turned off", a.lacks("Silk Board Patience"))
finally: finish("FUN", a)
sys.exit(bool(failures))
