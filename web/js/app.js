/* Startup, and wiring the screens, the map and the records together. */
import * as reset from "./reset.js";      // must stay first
import * as core from "./core.js";
import { BRIDGE, GEOCODER, TESTING } from "./config.js";
import { $, el, plural, toast } from "./dom.js";
import { hidden, loadBlocks, loadCorrections, onChange, owned, records } from "./store.js";
import { openLink } from "./gate.js";
import * as map from "./map.js";
import * as messages from "./messages.js";
import * as net from "./net.js";
import * as pins from "./pins.js";
import * as places from "./places.js";
import * as sheet from "./sheet.js";
import * as storage from "./storage.js";
import { placeScreen } from "./view-place.js";
import { wardScreen } from "./view-ward.js";
import { issueScreen } from "./view-issue.js";
import { chatScreen } from "./view-chat.js";
import { mineScreen } from "./view-mine.js";

const HOME = { center: [77.5946, 12.9716], zoom: 14.5 };
const FAR = 8, MOST_CELLS = 60;      // zoomed out further than this, nothing is followed
let selected = null;

/* ---------- moving between screens ---------- */
function open(screen, place, ward) {
  selected = place;
  map.hush(true); map.highlight(place, ward);
  if (!place) address("");
  screen.closed = () => { if (!sheet.showing(null)) return; selected = null; map.hush(false); map.highlight(null, null); address(""); };
  return sheet.open(screen);
}
const address = hash => history.replaceState(null, "", location.pathname + location.search + hash);
const shapeOf = async (city, index) => { try { return (await places.wards(city)).find(w => w.index === index) || null; } catch (e) { return null; } };
const go = {
  /* r: anything with place, lat and lon */
  async place(r) {
    const p = await map.visit(r.place, r.lon, r.lat);
    if (p) go.select(p); else toast("Could not open that place. Try again.", true);
  },
  async select(p) {
    net.readClaims(places.pieces(p));
    if (p.city) net.followContacts(p.city);
    const shapes = p.city && places.wardShapes(p.city);
    open(placeScreen(p, go), p, (shapes && shapes.find(w => w.index === p.ward)) || null);
    address(`#${p.id}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`);
    map.reveal(p);
    if (p.city && !shapes) { const ward = await shapeOf(p.city, p.ward); if (selected === p) map.highlight(p, ward); }
  },
  async ward(city, index) {
    const shape = await shapeOf(city, index);
    if (shape) { const [w, s, e, n] = shape.box; net.followCells(core.cells(w, s, e, n)); map.fit(shape.box); }
    open(wardScreen(city, index, go), null, shape);
  },
  issue(p, id) { const shapes = p.city && places.wardShapes(p.city); open(issueScreen(p, id, go), p, (shapes && shapes.find(w => w.index === p.ward)) || null); },
  chat(peer, place, name) { open(chatScreen(peer, place, name, go), null, null); },
  mine() { follow(); open(mineScreen(go), null, null); },
  unread() {
    const n = messages.unread();
    $("me").replaceChildren("My places", ...(n ? [el("span", { class: "count", "aria-label": plural(n, "unread message") }, String(n))] : []));
  } };
$("me").onclick = go.mine;
window.skBack = sheet.close;         // Android's back button

/* ---------- following records ---------- */
const cellOf = r => core.geohash(r.lat, r.lon, 4);
function follow() {
  const [w, s, e, n] = map.bounds(), c = map.center(), view = map.zoom() < FAR ? [] : core.cells(w, s, e, n);
  // My own places are always followed, so their issues show in My places.
  net.followCells([...(view.length > MOST_CELLS ? [] : view), ...places.myClaims().map(cellOf)]);
  const city = places.cityAt(c.lng, c.lat);
  if (city) Promise.all([places.wards(city.id), places.officials(city.id)]).then(([list, off]) => {
    if (drawn !== city.id) { drawn = city.id; map.drawWards(list, w => `${off.wards[w.index].no} ${off.wards[w.index].name}`); }
  }).catch(() => { /* tried again on the next move */ });
}
let drawn = null;
onChange(() => { places.reindex(); map.paint(); pins.update(); go.unread(); follow(); sheet.refresh(); });

/* ---------- links ---------- */
const PLACE_LINK = /^#((?:way|node|relation)\/\d+)@(-?[\d.]+),(-?[\d.]+)$/;
const placeLink = () => { const m = PLACE_LINK.exec(location.hash); return m && { place: m[1], lat: +m[2], lon: +m[3] }; };
function privateLink() {
  const hash = location.hash;
  if (!hash.startsWith("#me=")) return;
  address("");                       // keep the secret off the screen
  openLink(hash);
}
addEventListener("hashchange", () => { privateLink(); const r = placeLink(); if (r && !(selected && selected.id === places.canonical(r.place))) go.place(r); });

/* ---------- search and location ---------- */
$("search").onsubmit = async e => {
  e.preventDefault(); $("q").blur();
  const q = $("q").value.trim(), list = $("results");
  if (!q) return;
  const [w, s, east, n] = map.bounds(), box = [w - 0.2, n + 0.2, east + 0.2, s - 0.2].join(",");
  let found;
  try {
    const r = await fetch(`${GEOCODER}?format=jsonv2&limit=6&viewbox=${box}&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error(r.status);
    found = await r.json();
  } catch (err) { return toast("Search failed. Check your connection.", true); }
  const pick = x => { list.hidden = true; sheet.close(); map.jump(+x.lon, +x.lat, 16.5); };
  list.replaceChildren(...(found.length ? found.map(x => el("li", {}, el("button", { type: "button", on: { click: () => pick(x) } }, x.display_name)))
    : [el("li", { class: "none" }, `Nothing found for “${q}”.`)]));
  list.hidden = false;
};
$("q").addEventListener("input", () => { if (!$("q").value) $("results").hidden = true; });
$("locate").onclick = () => {
  if (!navigator.geolocation) return toast("Location is not available on this device.", true);
  navigator.geolocation.getCurrentPosition(g => map.showMe(g.coords.longitude, g.coords.latitude),
    () => toast("Could not get your location. Check that location is on and allowed.", true), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
};

/* ---------- startup ---------- */
async function start() {
  const link = placeLink(), last = storage.getJSON("view", null);
  let ready;
  try { ready = map.create(link ? { center: [link.lon, link.lat], zoom: 17 } : last && last.zoom > 3 ? last : HOME); }
  catch (e) { return $("map").replaceChildren(el("p", { class: "fail" }, "This browser cannot draw the map. Update it, or turn on graphics acceleration (WebGL).")); }
  privateLink();
  net.followMe();
  loadBlocks().catch(() => { /* the next visit tries again */ });
  loadCorrections().catch(() => { /* the listed contacts are shown until then */ });
  // Website only: the Android app already carries its own files.
  if ("serviceWorker" in navigator && !BRIDGE) navigator.serviceWorker.register("sw.js").catch(() => { /* works without it */ });
  const raw = await ready;
  if (TESTING) window.__sk = { map: raw, records, core, places, hidden, get sel() { return selected; }, get owned() { return owned; } };
  try { await places.loadCities(); } catch (e) { toast("Could not load city data. Check your connection.", true); }
  map.onMove(follow);
  map.onPick(p => { $("results").hidden = true; if (p) go.select(p); else sheet.close(); }, index => { $("results").hidden = true; if (drawn) go.ward(drawn, index); });
  await map.refresh();
  pins.start(raw, r => { $("results").hidden = true; go.place(r); });
  follow();
  if (link) await go.place(link);
  if (reset.happened) toast("Nammuru has started fresh. Everyone has a new account.");
  reset.clear().catch(() => { /* the next visit tries again */ });
  document.body.dataset.ready = "1";
}
// Another site must not show this one in a frame and trick people into tapping it.
if (window.top !== window.self) document.body.replaceChildren(el("p", {}, "Open Nammuru in its own window."));
else start();
