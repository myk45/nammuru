"""Publish a release: python3 tools/release.py [--dry-run] [--experimental]
An experimental one is marked as a pre-release, so "latest" keeps pointing at the last normal APK.
Set VERSION in web/js/config.js and describe it in CHANGELOG.md first. Stops at the first problem."""
import glob, os, re, subprocess, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); os.chdir(ROOT)
DRY = "--dry-run" in sys.argv; TRY = "--experimental" in sys.argv
def out(*cmd): return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout.strip()
def run(*cmd, **k): print("$", *cmd, flush=True); subprocess.run(cmd, check=True, **k)
def need(ok, problem):
    if not ok: sys.exit("Stopped: " + problem)

version = re.search(r'VERSION = "(\d+\.\d+\.\d+)"', open("web/js/config.js").read())[1]; tag = "v" + version
notes = re.search(rf"^## {re.escape(version)}\n(.*?)(?=^## |\Z)", open("CHANGELOG.md").read(), re.S | re.M)
need(notes and notes[1].strip(), f"CHANGELOG.md has no notes for {version}")
need(not out("git", "status", "--porcelain"), "there are uncommitted changes")
out("git", "fetch", "-q", "origin", "--tags"); need(not out("git", "log", "--oneline", "HEAD..origin/main"), "origin/main has commits that are missing here"); need(tag not in out("git", "tag").split(), f"{tag} already exists")
run(sys.executable, "tests/run.py")

run("./gradlew", "-q", "assembleRelease", cwd="android")
apk = f"cache/nammuru-{version}.apk"; os.replace("android/app/build/outputs/apk/release/app-release.apk", apk)
signer = sorted(glob.glob(os.path.join(os.environ["ANDROID_HOME"], "build-tools", "*", "apksigner")))[-1]
key = lambda f: re.search(r"certificate SHA-256 digest: (\w+)", out(signer, "verify", "--print-certs", f))[1]
last = out("gh", "release", "list", "-L1", "--json", "tagName", "--jq", ".[0].tagName").lstrip("v"); old = f"cache/previous-{last}.apk"
if not os.path.exists(old): run("gh", "release", "download", "v" + last, "-p", "*.apk", "-O", old)
need(key(apk) == key(old), "signed with another key, so phones could not update")
print("Same signing key as", last)

text = "**No download needed:** open https://myk45.github.io/nammuru/ on any phone or computer.\n\n" + notes[1].strip() + \
    f"\n\nTo update the Android app, install `nammuru-{version}.apk` over the old version; your places are kept. Needs Android 8 or newer.\n"
if DRY: print(text); sys.exit("Dry run: nothing was published.")
run("git", "push", "-q", "origin", "HEAD:main")
run("gh", "release", "create", tag, apk, "--target", out("git", "rev-parse", "HEAD"), "--title", "Nammuru " + version + (" (experimental)" if TRY else ""), *(["--prerelease"] if TRY else []), "--notes-file", "-", input=text, text=True)
print("The website follows once the tests pass on GitHub: gh run watch")
