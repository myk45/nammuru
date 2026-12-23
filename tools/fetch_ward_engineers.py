"""Add each ward's assistant engineer for road maintenance to the Bengaluru pack.

Data: City Officials by Bengawalk and Vonter, https://bengawalk.com/work/city-officials/, CC BY 4.0.
The project carried these over from the wards that existed before 2025, so names can be old. The app shows them as
unverified until people confirm them. Numbers that cannot belong to one ward engineer are left out, not guessed."""
import json, os, re, sys, urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SAVED = os.path.join(ROOT, "tools", "ward_engineers_bengaluru.json")
PACK = os.path.join(ROOT, "web", "data", "bengaluru", "officials.json")
RAW = "https://raw.githubusercontent.com/Vonter/city-officials/main/static/blr/officials.json"
SOURCE = {"name": "City Officials by Bengawalk and Vonter, CC BY 4.0", "url": "https://bengawalk.com/work/city-officials/"}
MOST_WARDS, MOST_NAMES = 8, 2        # beyond this a number is a shared line or a placeholder

def tidy(name):
    n = re.sub(r"\s+", " ", re.sub(r"\bA\.?E\.?$", "", name.strip())).strip(" .,-")
    return n.title() if n.isupper() or n.islower() else n
def fetch():
    rows = [r for r in json.load(urllib.request.urlopen(RAW, timeout=60)) if r["Department"] == "gba_ward" and r["Designation"] == "Assistant Engineer (Road Maintenance)"]
    found, wards, names = {}, defaultdict(set), defaultdict(set)
    for r in rows:
        p = re.sub(r"\D", "", r["Phone"])[-10:]
        if not re.fullmatch(r"[6-9]\d{9}", p): continue
        found[r["Area"]] = dict(name=tidy(r["Name"]), phone="+91" + p); wards[p].add(r["Area"])
        if r["Name"].strip(): names[p].add(tidy(r["Name"]).lower())
    shared = {p for p in wards if len(wards[p]) > MOST_WARDS or len(names[p]) > MOST_NAMES}
    kept = {a: e for a, e in sorted(found.items()) if e["phone"][3:] not in shared}
    print(len(rows), "rows,", len(kept), "wards kept, left out as shared lines:", {p: len(wards[p]) for p in shared})
    json.dump({"source": SOURCE, "wards": kept}, open(SAVED, "w"), ensure_ascii=False, indent=1)
def apply(off):
    """Also called by build_bengaluru.py, so a rebuilt pack keeps them."""
    saved = json.load(open(SAVED)); people = sorted({(e["phone"], e["name"]) for e in saved["wards"].values()}); at = {p: i for i, p in enumerate(people)}
    off["assistants"] = [dict(name=n, phone=p, email="") for p, n in people]; off["assistant_source"] = saved["source"]
    for w in off["wards"]:
        w.pop("ae", None); e = saved["wards"].get(f"{w['no']}: {w['name']}")
        if e: w["ae"] = at[(e["phone"], e["name"])]
    print(sum("ae" in w for w in off["wards"]), "of", len(off["wards"]), "wards have a ward engineer,", len(people), "people")

if __name__ == "__main__":
    fetch(); off = json.load(open(PACK)); apply(off)
    json.dump(off, open(PACK, "w"), ensure_ascii=False, separators=(",", ":"))
