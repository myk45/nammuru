"""Lists kept by hand must match the code: files cached for offline use, and hosts the security policy allows."""
import glob, json, os, re, sys
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web")
read = lambda p: open(os.path.join(WEB, p), encoding="utf-8").read()
bad = 0
def ok(name, passed, detail=""):
    global bad; bad += not passed; print(("ok   " if passed else "FAIL ") + name, "" if passed else detail)
shell = set(re.findall(r'"([^"]+)"', re.search(r"SHELL = \[(.*?)\]", read("sw.js"), re.S)[1])); files = {os.path.relpath(f, WEB) for f in glob.glob(WEB + "/js/*.js")} - {"js/moderate.js"}
ok("every module is cached for offline use", files == {s for s in shell if s.startswith("js/")}, files ^ {s for s in shell if s.startswith("js/")})
ok("every cached file exists", all(s == "./" or os.path.exists(os.path.join(WEB, s)) for s in shell))
config, core = read("js/config.js"), read("js/core.js")
hosts = {"https://" + h for h in re.findall(r'"([^"]+)"', re.search(r"HOSTS = \[(.*?)\]", core)[1])}; relays = set(re.findall(r'"(wss://[^"]+)"', config))
rule = lambda page, name: set(re.search(name + r" ([^;\"]+)", read(page))[1].split())
others = {re.match(r"https://[^/]+", u)[0] for u in re.findall(r'"(https://[^"]+)"', config)} - {"https://github.com"}
ok("index.html may reach every service it uses", relays | hosts | others <= rule("index.html", "connect-src"), (relays | hosts | others) - rule("index.html", "connect-src"))
ok("index.html may show photos", hosts <= rule("index.html", "img-src")); ok("moderate.html may reach relays and photos", relays <= rule("moderate.html", "connect-src") and hosts <= rule("moderate.html", "img-src"))
ok("no inline code", not re.search(r"<script>|<style| on\w+=| style=", read("index.html") + read("moderate.html")))
fixes = json.loads(read("corrections.json")); city = json.load(open(os.path.join(WEB, "data/bengaluru/officials.json"))); known = {x["phone"][1:] for x in city["engineers"] + city["assistants"] + list(city["mla"].values())}
bad_fixes = [k for k, c in fixes.items() if k not in known or not set(c) <= {"name", "phone", "email", "checked", "source"} or not re.fullmatch(r"\+\d{10,15}", c.get("phone", "+" + k)) or not re.fullmatch(r"\d{4}-\d\d-\d\d", c.get("checked", "")) or not c.get("source", "").startswith("https://")]
ok("every correction is for a listed contact, dated and sourced", not bad_fixes, bad_fixes)
log = open(os.path.join(WEB, "..", "CHANGELOG.md"), encoding="utf-8").read(); version = re.search(r'VERSION = "(.*?)"', config)[1]
ok("the changelog describes this version", f"## {version}" in log, version)
sys.exit(bool(bad))
