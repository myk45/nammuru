"""Download Bengaluru roads and public places from OpenStreetMap via Overpass."""
import json, os, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

CACHE = os.path.join(os.path.dirname(__file__), "..", "cache")
wards = json.load(open(os.path.join(CACHE, "wards.geojson")))
pts = []
def walk(c):
    if isinstance(c[0], (int, float)): pts.append(c)
    else:
        for x in c: walk(x)
for f in wards["features"]: walk(f["geometry"]["coordinates"])
W, E = min(p[0] for p in pts), max(p[0] for p in pts)
S, N = min(p[1] for p in pts), max(p[1] for p in pts)
print("bbox", S, W, N, E, flush=True)

HOSTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
ROADS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian"
def run(q, name, first=0):
    path = os.path.join(CACHE, name)
    if os.path.exists(path): return
    for a in range(8):
        try:
            req = urllib.request.Request(HOSTS[(a + first) % 2], urllib.parse.urlencode({"data": q}).encode(),
                                         {"User-Agent": "streetkeeper-data-build/0.1"})
            with urllib.request.urlopen(req, timeout=100) as r: d = json.load(r)
            if d.get("remark"): raise RuntimeError(d["remark"])
            json.dump(d, open(path, "w")); print(name, len(d["elements"]), flush=True); time.sleep(2); return
        except Exception as e:
            print("retry", name, e, flush=True); time.sleep(8)
    raise SystemExit("failed " + name)

K = 5
jobs = []
for i in range(K):
    for j in range(K):
        b = "%f,%f,%f,%f" % (S+(N-S)*i/K, W+(E-W)*j/K, S+(N-S)*(i+1)/K, W+(E-W)*(j+1)/K)
        jobs.append((f'''[out:json][timeout:90];(way["highway"~"^({ROADS})$"]({b});
way["highway"~"^(service|footway)$"]["name"]({b}););out body geom qt;''', f"osm_roads_{i}{j}.json", (i*K+j) % 2))
b = f"{S},{W},{N},{E}"
jobs.insert(0, (f'''[out:json][timeout:90];(
nwr["leisure"~"^(park|playground|garden|nature_reserve)$"]({b});
nwr["landuse"="recreation_ground"]({b});
nwr["natural"="water"]["name"]({b});
nwr["amenity"~"^(toilets|marketplace|library|community_centre|public_bath)$"]({b});
node["highway"="bus_stop"]({b});
);out body geom qt;''', "osm_places.json", 1))
# One request at a time per mirror.
with ThreadPoolExecutor(2) as ex:
    list(ex.map(lambda t: run(*t), jobs))
print("done")
