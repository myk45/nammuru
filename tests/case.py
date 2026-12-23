"""The history of one issue: logging contacts, who may, and the report."""
import base64
from ui import *
a, b = people({}, {"size": PHONE})
def log(x, how, result, text="", day=None):
    x.press("Add to history"); x.wait("document.querySelectorAll('dialog[open] select').length===3", 15)
    x.js("""const [h,w,r]=document.querySelectorAll('dialog[open] select');h.value=arguments[0];h.dispatchEvent(new Event('change'));r.value=arguments[1];
      document.querySelector('dialog[open] textarea').value=arguments[2];if(arguments[3])document.querySelector('dialog[open] input[type=date]').value=arguments[3]""", how, result, text, day)
    x.shoot("s_step"); x.choose("Save")
rows = lambda x: x.js("return [...document.querySelectorAll('.history li b')].map(n=>n.textContent)")
try:
    at = a.tap_road(); a.press("Own this"); a.has("You own this"); b.load(at); b.has("Owned by"); b.press("Pothole"); b.press("Report issue"); a.has("Current issues (1)")
    a.press("Ticket raised?"); a.fill("GBA-77"); time.sleep(.3); a.choose("Save"); a.has("Ticket raised: GBA-77")
    a.press("History"); ok("the history starts with the report and ticket", a.has("No contacts logged yet") and rows(a) == ["Reported: Pothole", "Ticket raised: GBA-77"], rows(a))
    log(a, "Called", "No answer"); ok("a call is logged", a.has("1 contact logged, 1 with no answer") and any(r.startswith("Called ") and r.endswith(": No answer") for r in rows(a)), a.text())
    b.press("History"); ok("the reporter sees it live", b.has("with no answer")); log(b, "Emailed", "Promised to fix it", "By Friday"); ok("and can add to it", a.has("By Friday") and len(rows(a)) == 4, rows(a))
    log(a, "Note", "", ""); ok("an empty note is refused", "Write something" in a.toast(), a.toast()); log(a, "Note", "", "Water collects here"); ok("a note is added", a.has("Water collects here") and "Note" in rows(a), rows(a))
    yesterday = time.strftime("%Y-%m-%d", time.localtime(time.time() - 2 * 86400)); log(a, "Visited", "Refused", "", yesterday); ok("an earlier date goes first and says when it was added", a.has(", added ") and rows(a)[0].startswith("Visited "), rows(a))
    n = len(rows(a)); a.press("Remove"); time.sleep(.3); a.choose("Remove entry"); ok("an entry can be removed", b.until("document.querySelectorAll('.history li').length===%d" % (n - 1)), rows(b))
    a.shoot("s_history"); pdf = base64.b64decode(a.cmd("WebDriver:Print", {"background": False})["value"]); open(os.path.join(CACHE, "report.pdf"), "wb").write(pdf); ok("it prints", pdf[:4] == b"%PDF")
    a.press("Back to"); a.has("You own this"); a.press("Mark as resolved"); a.has("Resolved (1)"); a.press("History"); ok("a resolved issue keeps its history", a.has("Resolved within a day") and rows(a)[-1] == "Marked as resolved", rows(a))
    b.quit(); b = App(PHONE); b.load(at); b.has("Resolved (1)"); b.press("History"); ok("anyone else can read it but not add", b.has("Marked as resolved") and "Add to history" not in b.text() and "Share report" in b.text(), b.text())
finally: finish("CASE", a, b)
sys.exit(bool(failures))
