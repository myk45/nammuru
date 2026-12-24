"""Run every test: python3 tests/run.py [suite ...]
JOBS=1 runs one suite at a time, for computers with little memory.
With --live, the browser suites that can run against the published site do so instead."""
import os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
LIVE = "--live" in sys.argv
SUITES = ["share", "people", "contacts", "case"] if LIVE else ["shell", "core", "share", "people", "contacts", "case", "history", "reconnect", "offline", "photos", "nocheck", "reset", "pins"]
names = [a for a in sys.argv[1:] if a != "--live"] or SUITES
def run(name):
    t = time.time()
    try: p = subprocess.run([sys.executable, os.path.join(HERE, name + ".py")] + (["--live"] if LIVE else []), capture_output=True, text=True, timeout=240); code, out = p.returncode, p.stdout + p.stderr
    except subprocess.TimeoutExpired as e: code, out = 1, (e.stdout or b"").decode() + "\ntimed out"
    print(f"{'PASS' if code == 0 else 'FAIL'}  {name}  {time.time() - t:.0f}s  {out.count(chr(10) + 'ok ') + out.startswith('ok ')} checks", flush=True)
    if code: print("\n".join("      " + l for l in out.splitlines() if not l.startswith("ok ")), flush=True)
    return code == 0
with ThreadPoolExecutor(int(os.environ.get("JOBS") or 2)) as ex: results = list(ex.map(run, names))      # each suite starts up to three browsers
sys.exit(not all(results))
