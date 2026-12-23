"""Fetch engineer-in-charge details for every public work on GBA Naksha.

Same anonymous endpoint the public map calls when a work is clicked.
Resumable; two workers with a pause so the server is not hammered.
Contractor phone numbers are deliberately not kept.
"""
import json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

CACHE = os.path.join(os.path.dirname(__file__), "..", "cache")
API = "https://gisapi.bbmp.gov.in/gba-naksha-api/api/works/"
KEEP = ("id", "engineer_incharge_name", "engineer_incharge_phone", "engineer_incharge_email",
        "corporation", "zone", "ward_number", "parastatal", "category", "road_name",
        "name_of_work", "work_name", "status", "start_date", "end_date", "package_start_date",
        "grant_year", "geometry")
OUT = os.path.join(CACHE, "works_detail.jsonl")

works = json.load(open(os.path.join(CACHE, "works_list.json")))["works"]
done = {json.loads(l)["id"] for l in open(OUT)} if os.path.exists(OUT) else set()
todo = [w["id"] for w in works if w["id"] not in done]

def get(i):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(API + str(i), timeout=30) as r:
                d = json.load(r)
            d = d.get("work", d)
            time.sleep(0.3)
            return {k: d.get(k) for k in KEEP}
        except Exception as e:
            err = e
            time.sleep(3 * (attempt + 1))
    print("failed", i, err, flush=True)

with open(OUT, "a") as f, ThreadPoolExecutor(2) as ex:
    for n, r in enumerate(ex.map(get, todo), 1):
        if r:
            f.write(json.dumps(r, ensure_ascii=False) + "\n"); f.flush()
        if n % 500 == 0:
            print(n, "/", len(todo), flush=True)
print("done")
