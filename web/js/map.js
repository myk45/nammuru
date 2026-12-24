/* The map: drawing places, claims and wards, and working out what was tapped. */
import { MAP_STYLE } from "./config.js";
import { middle } from "./core.js";
import { me } from "./account.js";
import { $, toast } from "./dom.js";
import * as places from "./places.js";
import * as storage from "./storage.js";

export const MIN = 14;               // roads can be picked from this zoom on
const NAMES = 12;                    // ward names show from this zoom on
const REACH = 16;                    // how far from a road a tap still counts, in pixels
const INK = "#14213d", KERB = "#ffc914", OWN = "#0b7a4b", FREE = "#f57c00", PICKED = "#2f6fed", PLAIN = "#7d8aa3", WARD = "#ffe600";
const NOTHING = { type: "FeatureCollection", features: [] };

let map, shown = new Set(), pickedPlace = null, pickedWard = null;
export const center = () => map.getCenter();
export const bounds = () => { const b = map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; };
export const zoom = () => map.getZoom();
export const jump = (lon, lat, z) => map.jumpTo({ center: [lon, lat], zoom: z });
export const ease = (lon, lat, z) => map.easeTo({ center: [lon, lat], zoom: z });

/* For game mode: where a point is on the screen, what is drawn now, a layer on top, and the first say in what a tap means. */
export const at = (lon, lat) => map.project([lon, lat]);
export const visible = () => [...shown].map(places.find).filter(Boolean);
export const cover = layer => map.getContainer().append(layer);
let first = null;
export const onTap = f => { first = f; };
/* start: { center, zoom }. Resolves once the map can be drawn on. */
export function create(start) {
  map = new window.maplibregl.Map({ container: "map", style: MAP_STYLE, center: start.center, zoom: start.zoom,
    maxZoom: 19, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
  map.touchZoomRotate.disableRotation();
  return new Promise(ok => map.on("load", () => { addLayers(); ok(map); }));
}

function addLayers() {
  for (const s of ["wards", "ward-names", "ward", "places", "dots", "sel"]) map.addSource(s, { type: "geojson", data: NOTHING });
  const own = ["get", "own"], is = shape => ["==", ["get", "shape"], shape], free = ["==", own, 0], taken = [">", own, 0];
  const colour = ["match", own, 2, KERB, 1, OWN, PLAIN], picked = ["match", own, 0, FREE, PICKED];   // orange: nobody owns it yet
  const width = (a, b, c) => ["interpolate", ["linear"], ["zoom"], MIN, a, 16, b, 19, c];
  const round = { "line-cap": "round", "line-join": "round" };
  const add = (id, type, source, filter, paint, more) => map.addLayer({ id, type, source, ...(filter && { filter }), paint, ...more });
  add("ward-fill", "fill", "ward", null, { "fill-color": WARD, "fill-opacity": 0.14 });
  add("area", "fill", "places", is("area"), { "fill-color": ["match", own, 2, KERB, 1, OWN, ["match", ["get", "kind"], "lake", "#6fb1d6", "#8cc59a"]], "fill-opacity": 0.4 });
  add("road", "line", "places", ["all", is("line"), free], { "line-color": PLAIN, "line-opacity": 0.5, "line-width": width(1.2, 3, 8) }, { layout: round });
  // Ward borders often run along roads, so they go above them. Yellow needs a dark edge to show on a pale map.
  add("wards-case", "line", "wards", null, { "line-color": INK, "line-width": width(4, 6, 8) }, { minzoom: 10, layout: round });
  add("wards", "line", "wards", null, { "line-color": WARD, "line-width": width(2.5, 4, 5.5) }, { minzoom: 10, layout: round });
  add("ward-case", "line", "ward", null, { "line-color": INK, "line-width": width(8, 10, 12) }, { layout: round });
  add("ward", "line", "ward", null, { "line-color": WARD, "line-width": width(5.5, 7, 9) }, { layout: round });
  add("road-case", "line", "places", ["all", is("line"), taken], { "line-color": ["match", own, 2, INK, OWN], "line-width": width(4, 7, 13) }, { layout: round });
  add("road-mine", "line", "places", ["all", is("line"), ["==", own, 2]], { "line-color": KERB, "line-width": width(3, 5, 10), "line-dasharray": [2, 2] });
  const thick = (a, b) => ["match", own, 0, a, b];
  add("sel-area", "fill", "sel", ["all", is("area"), free], { "fill-color": FREE, "fill-opacity": 0.45 });
  add("sel-case", "line", "sel", ["!", is("point")], { "line-color": picked, "line-opacity": thick(0.95, 0.45), "line-width": width(thick(5, 10), thick(8, 15), thick(15, 24)) }, { layout: round });
  add("point", "circle", "places", is("point"), { "circle-radius": width(3, 5, 9), "circle-color": colour, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 }, { minzoom: 15 });
  add("sel-pt", "circle", "sel", is("point"), { "circle-radius": 13, "circle-color": picked, "circle-opacity": thick(0.9, 0.4) });
  add("dots", "circle", "dots", null, { "circle-radius": 6, "circle-color": colour, "circle-stroke-color": INK, "circle-stroke-width": 1.5 }, { maxzoom: MIN });
  // The font comes with the map style; the plain style used in tests has none.
  if (map.getStyle().glyphs) add("ward-names", "symbol", "ward-names", null, { "text-color": INK, "text-halo-color": "#fff", "text-halo-width": 2 },
    { minzoom: NAMES, maxzoom: 15, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-max-width": 7 } });
}

/* ---------- drawing ---------- */
const ownership = r => !r ? 0 : r.by === me ? 2 : 1;
function feature(p) {
  const geometry = p.type === "line" ? { type: "MultiLineString", coordinates: p.lines }
    : p.type === "area" ? { type: "MultiPolygon", coordinates: p.lines.map(l => [l]) } : { type: "Point", coordinates: [p.lon, p.lat] };
  return { type: "Feature", geometry, properties: { id: p.id, own: ownership(places.ownerOf(p)), kind: p.kind, shape: p.type } };
}
const wardFeature = w => ({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: w.polygons }, properties: {} });
const put = (source, features) => map.getSource(source).setData({ type: "FeatureCollection", features });
export function paint() {
  if (!map || !map.getSource("sel")) return;
  const drawn = [...shown].map(places.find).filter(Boolean);
  if (pickedPlace && !shown.has(pickedPlace.id)) drawn.push(pickedPlace);
  put("places", drawn.map(feature));
  put("dots", places.claims().map(r => ({ type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { own: ownership(r) } })));
  put("sel", pickedPlace ? [feature(pickedPlace)] : []);
  put("ward", pickedWard ? [wardFeature(pickedWard)] : []);
  hint();
}
const label = (w, name) => ({ type: "Feature", geometry: { type: "Point", coordinates: middle(w.polygons) }, properties: { name, index: w.index } });
/* nameOf: turns a ward into its label. */
export function drawWards(list, nameOf) { put("wards", list.map(wardFeature)); put("ward-names", list.map(w => label(w, nameOf(w)))); }
/* Highlight a place, a ward, both or neither. */
export function highlight(place, ward) { pickedPlace = place; pickedWard = ward; paint(); }
let quiet = false;
export function hush(on) { quiet = on; hint(); }
function hint(text) {
  const c = map.getCenter();
  $("hint").textContent = text !== undefined ? text : quiet ? "" : zoom() < MIN ? (zoom() >= NAMES && places.cityAt(c.lng, c.lat) ? "Tap a ward name, or zoom in to pick a road" : "Zoom in to pick a road or park")
    : places.cityAt(c.lng, c.lat) ? "Tap a road, park, lake or bus stop" : "Tap a road or park. No officials listed here yet.";
}

let turn = 0;
/* Load and draw the places in view. An answer for a view we have left is ignored. */
export async function refresh() {
  const my = ++turn;
  if (zoom() < MIN) { shown = new Set(); paint(); return; }
  const got = await places.load(...bounds());
  if (my !== turn) return;
  if (got.failed) toast("Some roads could not load. Check your connection.", true);
  shown = got.ids;
  places.reindex();                  // new tiles can join pieces of a road
  paint();
}
export function onMove(f) {
  map.on("moveend", () => {
    const c = center();
    storage.setJSON("view", { center: [c.lng, c.lat], zoom: zoom() });
    refresh(); f();
  });
}

/* On phones the sheet covers the lower map, so lift the place into the visible strip. */
const PHONE = 760;
/* whole: also when its middle, where a monster stands, is off the screen or behind the search bar. */
export function reveal(p, whole) {
  const h = innerHeight, q = map.project([p.lon, p.lat]), off = whole && (q.x < 40 || q.x > innerWidth - 40 || q.y < h * 0.16);
  if (off && innerWidth >= PHONE) map.easeTo({ center: [p.lon, p.lat], duration: 350 });
  if (innerWidth < PHONE && (off || q.y > h * 0.27)) map.easeTo({ center: [p.lon, p.lat], offset: [0, -h * 0.31], duration: 350 });
}
export function fit([w, s, e, n]) {
  const phone = innerWidth < PHONE, side = 24;
  map.fitBounds([[w, s], [e, n]], { duration: 500, padding: phone ? { top: 80, bottom: innerHeight * 0.62, left: side, right: side } : { top: 40, bottom: 40, left: 480, right: 40 } });
}
let dot = null;
export function showMe(lon, lat) {
  if (!dot) dot = new window.maplibregl.Marker({ color: PICKED });
  dot.setLngLat([lon, lat]).addTo(map); jump(lon, lat, 17);
}

/* ---------- picking ---------- */
function distance(p, q) {
  let best = Infinity;
  for (const l of p.lines) for (let i = 0; i < l.length; i++) {
    const a = map.project(l[i]), b = map.project(l[Math.min(i + 1, l.length - 1)]), dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
  }
  return best;
}
const around = (q, r) => [[q.x - r, q.y - r], [q.x + r, q.y + r]];
function pick(q) {
  const ids = new Set(map.queryRenderedFeatures(around(q, REACH), { layers: ["area", "road", "road-case", "point"] }).map(f => f.properties.id));
  const near = [...ids].map(places.find).filter(Boolean).map(p => ({ p, d: distance(p, q) }));
  const best = t => near.filter(n => n.p.type === t && n.d <= REACH).sort((a, b) => a.d - b.d)[0];
  const point = best("point"), line = best("line");
  if (point && (!line || point.d <= 12)) return point.p;
  if (line) return line.p;
  const under = new Set(map.queryRenderedFeatures([q.x, q.y], { layers: ["area"] }).map(f => f.properties.id));
  // The smallest area wins, so a playground inside a park stays tappable.
  const size = p => { const x = p.lines[0].map(c => c[0]), y = p.lines[0].map(c => c[1]); return (Math.max(...x) - Math.min(...x)) * (Math.max(...y) - Math.min(...y)); };
  return near.filter(n => under.has(n.p.id)).map(n => n.p).sort((a, b) => size(a) - size(b))[0];
}
const nearest = (list, lon, lat) => { const q = map.project([lon, lat]); return list.sort((a, b) => distance(a, q) - distance(b, q))[0]; };

/* f(place) for a tap on a place, f(null) for a tap on nothing, onWard(index) for a tap on a ward's name. */
export function onPick(f, onWard) {
  let taps = 0;
  map.on("click", async e => {
    if (first && first(e.point)) return;
    const my = ++taps, ward = map.getLayer("ward-names") && map.queryRenderedFeatures(around(e.point, 4), { layers: ["ward-names"] })[0];
    if (ward) return onWard(ward.properties.index);
    if (zoom() < MIN) {
      const d = map.queryRenderedFeatures(around(e.point, 12), { layers: ["dots"] })[0];
      map.easeTo({ center: d ? d.geometry.coordinates : e.lngLat, zoom: 16 });
      return;
    }
    let p = pick(e.point);
    if (!p && !places.inPack(e.lngLat.lng, e.lngLat.lat)) {
      hint("Looking up OpenStreetMap…");
      try { p = nearest(await places.lookUp(e.lngLat.lng, e.lngLat.lat), e.lngLat.lng, e.lngLat.lat); }
      catch (err) { if (my === taps) toast("OpenStreetMap lookup failed. Try again in a moment.", true); }
      if (my !== taps) return;       // tapped somewhere else meanwhile
      hint();
    }
    f(p || null);
  });
}
/* Go to a place by id and position. Resolves to the place, or null. */
export async function visit(id, lon, lat) {
  jump(lon, lat, 17);
  await refresh();
  const p = places.find(id);
  if (p) return p;
  try { return nearest(await places.lookUp(lon, lat, id), lon, lat) || null; } catch (e) { return null; }
}
