/* Roads, parks, lakes and wards: from the prebuilt city pack, or live from OpenStreetMap elsewhere. */
import { inside } from "./core.js";
import { OVERPASS } from "./config.js";
import { me } from "./account.js";
import { owned } from "./store.js";

const OVERPASS_WAIT = 20000;
async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }
/* Remember the promise, but forget failures so the next call tries again. */
function once(cache, key, load) {
  if (!cache.has(key)) cache.set(key, load().catch(e => { cache.delete(key); throw e; }));
  return cache.get(key);
}

export let cities = [];
export async function loadCities() {
  cities = await getJSON("data/cities.json");
  cities.forEach(c => { c.has = new Set(c.tiles); });
}
export const cityAt = (lon, lat) => cities.find(c => lon >= c.bbox[0] && lon <= c.bbox[2] && lat >= c.bbox[1] && lat <= c.bbox[3]);
const tileKey = (c, lon, lat) => Math.floor(lon / c.cell) + "_" + Math.floor(lat / c.cell);
/* Does a city pack cover this point? If not, ask OpenStreetMap directly. */
export const inPack = (lon, lat) => { const c = cityAt(lon, lat); return !!c && c.has.has(tileKey(c, lon, lat)); };

/* ---------- places ---------- */
const places = new Map();            // id -> place
const alias = new Map();             // any piece of a merged road -> id of the whole
export const canonical = id => alias.get(id) || id;
export const find = id => places.get(canonical(id));
export const same = p => id => canonical(id) === p.id;

function add(o, city) {
  const known = places.get(o.i);
  // A live lookup knows nothing about wards, so pack data replaces it when it arrives.
  if (known && (known.city || !city)) return known;
  const lines = o.g.map(a => { const l = []; for (let i = 0; i < a.length; i += 2) l.push([a[i] / 1e5, a[i + 1] / 1e5]); return l; });
  const main = lines.reduce((a, b) => b.length > a.length ? b : a);
  let [lon, lat] = main[main.length >> 1];
  if (o.k !== "road") {
    const xs = main.map(c => c[0]), ys = main.map(c => c[1]);
    lon = (Math.min(...xs) + Math.max(...xs)) / 2; lat = (Math.min(...ys) + Math.max(...ys)) / 2;
  }
  const p = Object.assign(known || {}, { id: o.i, kind: o.k, ward: o.w, city, works: o.wk || [], lines, lat, lon,
    type: o.k === "road" ? "line" : main.length > 3 ? "area" : "point",
    title: o.n || (o.k === "road" ? "Unnamed road" : "Unnamed " + o.k) });
  places.set(p.id, p);
  (o.m || []).forEach(w => alias.set("way/" + w, p.id));
  return p;
}
export const pieces = p => [p.id, ...[...alias].filter(([, id]) => id === p.id).map(([w]) => w)];

const tiles = new Map();
/* Every place in a box. Failed tiles are skipped and counted. */
export async function load(west, south, east, north) {
  const jobs = [];
  for (const c of cities)
    for (let x = Math.floor(west / c.cell); x <= Math.floor(east / c.cell); x++)
      for (let y = Math.floor(south / c.cell); y <= Math.floor(north / c.cell); y++) {
        const k = x + "_" + y;
        if (c.has.has(k)) jobs.push(once(tiles, c.id + "/" + k, () => getJSON(`data/${c.id}/t/${k}.json`).then(a => a.map(o => add(o, c.id).id))));
      }
  const got = await Promise.allSettled(jobs);
  return { ids: new Set(got.flatMap(r => r.value || [])), failed: got.filter(r => r.status === "rejected").length };
}

/* ---------- who owns what ---------- */
let byPlace = new Map();             // the OSM way a claim was made on may be one piece of a longer road
export function reindex() {
  byPlace = new Map();
  for (const [id, r] of owned) {
    const k = canonical(id), o = byPlace.get(k);
    if (!o || r.at < o.at || (r.at === o.at && r.id < o.id)) byPlace.set(k, r);
  }
}
export const ownerOf = p => byPlace.get(p.id);
export const claims = () => [...byPlace.values()];
export const myClaims = () => claims().filter(r => r.by === me).sort((a, b) => b.at - a.at);

/* ---------- officials and wards ---------- */
const packs = new Map(), shapes = new Map(), loaded = new Map();
export const officials = city => once(packs, city, () => getJSON(`data/${city}/officials.json`));
/* Resolves to [{ index, polygons, box }]. */
export const wards = city => once(shapes, city, async () => {
  const list = (await getJSON(`data/${city}/wards.geojson`)).features.map(f => {
    const polygons = f.geometry.coordinates, xs = polygons.flat(2).map(c => c[0]), ys = polygons.flat(2).map(c => c[1]);
    return { index: f.properties.w, polygons, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  loaded.set(city, list);
  return list;
});
export const wardShapes = city => loaded.get(city) || null;    // null until they have loaded
const found = new Map();
/* The ward a record belongs to: from its place if we have it, else from its position. */
export function wardOf(r, city) {
  const p = find(r.place);
  if (p && p.city === city) return p.ward;
  const k = `${city}|${r.lat}|${r.lon}`;
  if (!found.has(k)) {
    const w = (loaded.get(city) || []).find(w => r.lon >= w.box[0] && r.lon <= w.box[2] && r.lat >= w.box[1] && r.lat <= w.box[3] && inside(w.polygons, r.lon, r.lat));
    if (!loaded.has(city)) return -1;
    found.set(k, w ? w.index : -1);
  }
  return found.get(k);
}

/* ---------- anywhere outside a city pack: one live Overpass lookup per tap ---------- */
export async function lookUp(lon, lat, id) {
  const a = `(around:25,${lat},${lon})`;
  const q = id ? `[out:json][timeout:20];${id.split("/")[0]}(${id.split("/")[1]});out geom;`
    : `[out:json][timeout:20];(way${a}[highway][highway!~"^(service|footway|path|cycleway|track|steps|corridor|construction|proposed)$"];`
      + `way${a}[leisure~"^(park|playground)$"];way${a}[natural=water][name];node${a}[highway=bus_stop];);out geom;`
      + `is_in(${lat},${lon})->.a;way(pivot.a)[leisure~"^(park|playground)$"];out geom;`;
  let data = null, err;
  for (const u of OVERPASS) {
    try {
      const r = await fetch(u, { method: "POST", body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(OVERPASS_WAIT) });
      if (!r.ok) throw new Error(r.status);
      data = await r.json(); break;
    } catch (e) { err = e; }
  }
  if (!data) throw err;
  return data.elements.filter(e => e.tags && (e.geometry || e.type === "node")).map(e => {
    const t = e.tags, g = (e.geometry || [e]).filter(Boolean).flatMap(c => [Math.round(c.lon * 1e5), Math.round(c.lat * 1e5)]);
    const k = t.leisure || (t.natural === "water" ? "lake" : t.highway === "bus_stop" ? "bus stop" : "road");
    return add({ i: e.type + "/" + e.id, k, n: t["name:en"] || t.name, w: -1, g: [g] }, null);
  });
}
