"""Turn cached OSM + GBA data into the static city pack in web/data/bengaluru."""
import json, math, os, re, shutil
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CACHE = os.path.join(ROOT, "cache")
OUT = os.path.join(ROOT, "web", "data", "bengaluru")
CELL = 0.02            # tile size in degrees
KX, KY = 108500.0, 110600.0   # metres per degree near 13 N
load = lambda n: json.load(open(os.path.join(CACHE, n)))

# ---------- wards ----------
def rings(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
def in_ring(x, y, r):
    c = False; j = len(r) - 1
    for i in range(len(r)):
        xi, yi, xj, yj = r[i][0], r[i][1], r[j][0], r[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c
def simplify(p, tol):
    """Douglas-Peucker on [lon, lat] points; tol in metres."""
    if len(p) < 3: return p
    keep = {0, len(p) - 1}; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop(); best = tol; bi = None
        for i in range(a + 1, b):
            d = seg_dist(p[i], p[a], p[b])
            if d > best: best, bi = d, i
        if bi: keep.add(bi); st += [(a, bi), (bi, b)]
    return [p[i] for i in sorted(keep)]
def seg_dist(p, a, b):
    px, py = (p[0]-a[0])*KX, (p[1]-a[1])*KY
    bx, by = (b[0]-a[0])*KX, (b[1]-a[1])*KY
    L = bx*bx + by*by
    t = 0 if L == 0 else max(0, min(1, (px*bx + py*by) / L))
    return math.hypot(px - t*bx, py - t*by)

wards = []
for f in load("wards.geojson")["features"]:
    p = f["properties"]
    polys = [[[c[:2] for c in r] for r in poly] for poly in rings(f["geometry"])]
    xs = [c[0] for q in polys for c in q[0]]; ys = [c[1] for q in polys for c in q[0]]
    wards.append(dict(polys=polys, box=(min(xs), min(ys), max(xs), max(ys)),
        c=((min(xs)+max(xs))/2, (min(ys)+max(ys))/2),
        no=int(p["ward_id"]), name=p["ward_name"].strip(), kn=p["ward_name_kn"], corp=p["Corporation"],
        zone=p["zone_name"], ac=p["ac_no"], acn=p["ac"]))
wards.sort(key=lambda w: (w["corp"], w["no"]))
def ward_at(x, y):
    for i, w in enumerate(wards):
        b = w["box"]
        if b[0] <= x <= b[2] and b[1] <= y <= b[3]:
            for poly in w["polys"]:
                if in_ring(x, y, poly[0]) and not any(in_ring(x, y, h) for h in poly[1:]): return i
    return -1

# ---------- places from OSM ----------
def coords(geom): return [(round(q["lon"], 5), round(q["lat"], 5)) for q in geom if q]
def name_of(t): return (t.get("name:en") or t.get("name") or "").strip()
seen = {}
for n in sorted(os.listdir(CACHE)):
    if re.match(r"osm_roads_\d\d\.json$", n):
        for e in load(n)["elements"]:
            if e["type"] == "way" and e.get("geometry"): seen[e["id"]] = e
print("road ways", len(seen))
places = []
groups = defaultdict(list)
for i, e in seen.items():
    t = e["tags"]
    if t.get("access") in ("private", "no") or t.get("area") == "yes": continue
    c = coords(e["geometry"])
    if len(c) < 2: continue
    w = ward_at(*c[len(c)//2])
    if w < 0: continue
    n = name_of(t); r = dict(id=i, c=c, w=w, n=n, hw=t["highway"])
    if n: groups[(w, n.lower())].append(r)
    else: places.append(dict(id=f"way/{i}", m=[i], n="", k="road", s=t["highway"], w=w, g=[c]))

# Same name in the same ward is one road, if the pieces touch or lie within 60 m
# (dual carriageways, short OSM gaps). "1st Main" in two layouts stays two roads.
def near(a, b):
    for p, q in ((a, b), (b, a)):
        for e in (p["c"][0], p["c"][-1], p["c"][len(p["c"])//2]):
            for k in range(len(q["c"]) - 1):
                if seg_dist(e, q["c"][k], q["c"][k+1]) < 60: return True
    return False
rank = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential"]
for (w, _), rs in groups.items():
    left = set(range(len(rs)))
    while left:
        comp = [left.pop()]; k = 0
        while k < len(comp):
            hit = [j for j in left if near(rs[comp[k]], rs[j])]
            left -= set(hit); comp += hit; k += 1
        m = sorted((rs[j] for j in comp), key=lambda r: r["id"])
        hw = min((r["hw"] for r in m), key=lambda h: rank.index(h) if h in rank else 9)
        places.append(dict(id=f"way/{m[0]['id']}", m=[r["id"] for r in m], n=Counter(r["n"] for r in m).most_common(1)[0][0],
                           k="road", s=hw, w=w, g=[r["c"] for r in m]))
print("roads", len(places), "named", sum(bool(p["n"]) for p in places))

def kind(t):
    l, a = t.get("leisure"), t.get("amenity")
    if l in ("park", "garden", "nature_reserve"): return "park"
    if l == "playground" or t.get("landuse") == "recreation_ground": return "playground"
    if t.get("natural") == "water": return "lake"
    if t.get("highway") == "bus_stop": return "bus stop"
    return {"toilets": "public toilet", "marketplace": "market", "library": "library", "community_centre": "community hall"}.get(a)
def join(ws):
    """Stitch multipolygon member ways into closed rings."""
    ws = [list(w) for w in ws if len(w) > 1]; out = []
    while ws:
        r = ws.pop()
        while r[0] != r[-1]:
            for i, w in enumerate(ws):
                if w[0] == r[-1]: r += w[1:]; ws.pop(i); break
                if w[-1] == r[-1]: r += w[::-1][1:]; ws.pop(i); break
            else: break
        if r[0] == r[-1] and len(r) > 3: out.append(r)
    return out
for e in load("osm_places.json")["elements"]:
    t = e.get("tags", {}); k = kind(t)
    if not k or t.get("access") in ("private", "no", "customers", "residents"): continue
    n = name_of(t)
    if t.get("leisure") == "garden" and not n: continue
    if k in ("library", "community hall") and not n: continue
    if e["type"] == "node": g = [[(round(e["lon"], 5), round(e["lat"], 5))]]
    elif e["type"] == "way":
        g = [coords(e.get("geometry", []))]
        if len(g[0]) < 4 or g[0][0] != g[0][-1]: continue
    else:
        g = join([coords(m.get("geometry", [])) for m in e["members"] if m.get("role") != "inner"])
        if not g: continue
    pts = [c for r in g for c in r]
    x = (min(c[0] for c in pts) + max(c[0] for c in pts)) / 2; y = (min(c[1] for c in pts) + max(c[1] for c in pts)) / 2
    w = ward_at(x, y)
    if w < 0: continue
    places.append(dict(id=f"{e['type']}/{e['id']}", m=[], n=n, k=k, s="", w=w, g=g))
print("by kind", Counter(p["k"] for p in places))

# ---------- engineers from GBA Naksha works ----------
def phone(s):
    for d in re.findall(r"\d{10,12}", re.sub(r"[\s-]", "", str(s or ""))):
        if len(d) == 10 and d[0] in "6789": return "+91" + d
        if len(d) == 12 and d.startswith("91"): return "+" + d
def lines(g):
    if not g: return []
    return {"LineString": lambda c: [c], "MultiLineString": lambda c: c, "Point": lambda c: [[c]]}.get(g["type"], lambda c: [])(g["coordinates"])
geo = defaultdict(list)
for f in load("works_geojson.json")["features"]: geo[f["properties"]["id"]] += lines(f["geometry"])
works = []; engs = {}; tally = defaultdict(Counter); last = {}
grid = defaultdict(list)     # ~55 m buckets of road segments, for matching a work to a road
B = 0.0005
def stretch(a, b, step=40):
    n = max(1, int(math.hypot((a[0]-b[0])*KX, (a[1]-b[1])*KY) / step))
    return [(a[0]+(b[0]-a[0])*i/n, a[1]+(b[1]-a[1])*i/n) for i in range(n + 1)]
for pi, p in enumerate(places):
    if p["k"] != "road": continue
    for l in p["g"]:
        for a, b in zip(l, l[1:]):
            for c in {(int(q[0]/B), int(q[1]/B)) for q in stretch(a, b)}: grid[c].append((pi, a, b))
raw = [json.loads(l) for l in open(os.path.join(CACHE, "works_detail.jsonl"))]
for d in raw:
    ph = phone(d["engineer_incharge_phone"]); nm = re.sub(r"\s+", " ", d["engineer_incharge_name"] or "").strip()
    ls = [l for l in (geo.get(d["id"]) or lines(d["geometry"])) if l]
    if not ph or not nm or not ls: continue
    em = (d["engineer_incharge_email"] or "").strip()
    e = engs.setdefault(ph, dict(names=Counter(), phone=ph, email="", dept=Counter()))
    e["names"][nm] += 1; e["dept"][d["parastatal"] or ""] += 1
    if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", em): e["email"] = em
    pts = [q for l in ls for q in ([tuple(l[0][:2])] if len(l) == 1 else [z for a, b in zip(l, l[1:]) for z in stretch(a, b)])]
    ws = Counter(ward_at(*q) for q in pts[::max(1, len(pts)//8)]); title = d["name_of_work"] or d["work_name"] or d["category"] or ""
    for w in ws:
        if w >= 0: tally[w][ph] += 1; last[(w, ph)] = re.sub(r"\s+", " ", title).strip()[:160]
    hit = Counter()
    for q in pts:
        cx, cy = int(q[0]/B), int(q[1]/B)
        hit.update({pi for dx in (-1, 0, 1) for dy in (-1, 0, 1) for pi, a, b in grid.get((cx+dx, cy+dy), ()) if seg_dist(q, a, b) < 15})
    for pi, c in hit.items():
        if c >= 3 or c * 2 >= len(pts):
            places[pi].setdefault("wk", []).append((c, ph, re.sub(r"\s+", " ", title).strip()[:160], d["status"] or ""))
order = sorted(engs); idx = {p: i for i, p in enumerate(order)}
engineers = [dict(name=engs[p]["names"].most_common(1)[0][0], phone=p, email=engs[p]["email"], dept=engs[p]["dept"].most_common(1)[0][0]) for p in order]
direct = 0; wj = []
for i, w in enumerate(wards):
    t = tally.get(i); frm = None
    if t: direct += 1
    else:
        c = [j for j in tally if wards[j]["corp"] == w["corp"]]
        # Engineering divisions follow assembly constituencies, so prefer the same one.
        c.sort(key=lambda j: (wards[j]["ac"] != w["ac"], wards[j]["zone"] != w["zone"], math.dist(wards[j]["c"], w["c"])))
        if c: t, frm = tally[c[0]], c[0]
    es = [dict(e=idx[p], n=n, work=last[(frm if frm is not None else i, p)]) for p, n in (t or Counter()).most_common(3)]
    wj.append(dict(no=w["no"], name=w["name"], kn=w["kn"], corp=w["corp"], zone=w["zone"], ac=w["ac"], acn=w["acn"], eng=es,
                   **({"near": wards[frm]["name"]} if frm is not None else {})))
print("works", len(raw), "engineers", len(engineers), "wards with own engineer", direct, "/", len(wards),
      "| none at all", sum(not w["eng"] for w in wj), "| roads with a work", sum("wk" in p for p in places))

# ---------- write ----------
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(os.path.join(OUT, "t"))
dump = lambda o, *n: json.dump(o, open(os.path.join(OUT, *n), "w"), ensure_ascii=False, separators=(",", ":"))
tiles = defaultdict(list)
for p in places:
    g = [simplify(l, 1.5) for l in p["g"]]
    o = dict(i=p["id"], k=p["k"], w=p["w"], g=[[v for c in l for v in (round(c[0]*1e5), round(c[1]*1e5))] for l in g])
    if p["n"]: o["n"] = p["n"]
    if p["s"]: o["s"] = p["s"]
    if len(p["m"]) > 1: o["m"] = p["m"]
    if "wk" in p:
        best = {}
        for c, ph, title, st in sorted(p["wk"], reverse=True): best.setdefault(ph, [idx[ph], title, st])
        o["wk"] = list(best.values())[:2]
    for c in {(math.floor(q[0]/CELL + 1e-9), math.floor(q[1]/CELL + 1e-9)) for l in p["g"] for q in l}: tiles[c].append(o)
for (x, y), v in tiles.items(): dump(v, "t", f"{x}_{y}.json")
dump(dict(type="FeatureCollection", features=[dict(type="Feature", properties=dict(w=i),
     geometry=dict(type="MultiPolygon", coordinates=[[[[round(c[0], 5), round(c[1], 5)] for c in simplify(r, 8)] for r in poly] for poly in w["polys"]]))
     for i, w in enumerate(wards)]), "wards.geojson")
off = json.load(open(os.path.join(ROOT, "tools", "officials_bengaluru.json")))
off["wards"] = wj; off["engineers"] = engineers
off["engineer_source"] = dict(name="GBA Naksha, engineer in charge of public works", url="https://gba.karnataka.gov.in/unified-gis-platform/map")
__import__("fetch_ward_engineers").apply(off)
dump(off, "officials.json")
b = [min(w["box"][0] for w in wards), min(w["box"][1] for w in wards), max(w["box"][2] for w in wards), max(w["box"][3] for w in wards)]
json.dump([dict(id="bengaluru", name="Bengaluru", bbox=[round(v, 4) for v in b], center=[77.5946, 12.9716], cell=CELL, tiles=sorted(f"{x}_{y}" for x, y in tiles))],
          open(os.path.join(ROOT, "web", "data", "cities.json"), "w"), separators=(",", ":"))
sz = [os.path.getsize(os.path.join(OUT, "t", f)) for f in os.listdir(os.path.join(OUT, "t"))]
print("places", len(places), "tiles", len(sz), "total MB", sum(sz)/1e6, "max KB", max(sz)/1e3)
