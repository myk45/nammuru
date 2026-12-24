/* Photo thumbnails on the map: the newest photo of each place with an open problem.
   Pins that would overlap are drawn as one with a total, and far out only the numbers are left. */
import { cluster, photoPlaces } from "./core.js";
import { el, plural } from "./dom.js";
import { hidden, records } from "./store.js";
import { kinds } from "./report.js";
import { picture } from "./picture.js";
import * as places from "./places.js";

const FROM = 8, PHOTOS = 12, LARGE = 15.5;     // zooms from which numbers, small photos and large photos show
const GAP = { number: 44, small: 54, large: 74 }, MOST = 30, EDGE = 80, DEEPEST = 18;
let map, open, list = [], drawn = new Map(), waiting = 0;

/* f(record) is called for a tap on the photo of one place. */
export function start(raw, f) {
  map = raw; open = f;
  // While zooming, regroup now and then, so pins do not pile up.
  map.on("zoom", () => { if (!waiting) waiting = setTimeout(() => { waiting = 0; draw(); }, 120); });
  map.on("moveend", draw);
  update();
}
export function update() {
  if (!map) return;
  list = photoPlaces(records, places.canonical, hidden);
  draw();
}
function tap(group) {
  const lon = group.map(p => p.lon), lat = group.map(p => p.lat), box = [[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]];
  if (group.length === 1 || map.getZoom() >= DEEPEST) return open(group[0].issue);
  map.fitBounds(box, { padding: 90, maxZoom: DEEPEST, duration: 500 });
}
function pin(group, size) {
  const { issue } = group[0], total = group.reduce((n, p) => n + p.open, 0);
  const name = group.length > 1 ? `${plural(total, "problem")} at ${group.length} places. Zoom in` : `${kinds(issue)}, ${issue.title || "unnamed place"}`;
  const node = el("button", { type: "button", class: "pin " + size, "aria-label": name, title: name, on: { click: e => { e.stopPropagation(); tap(group); } } });
  if (size !== "number") node.append(picture(issue.img, { alt: "", loading: "lazy", draggable: "false" }, () => { node.className = "pin number"; node.replaceChildren(String(total)); }));
  if (size === "number") node.append(String(total)); else if (total > 1) node.append(el("span", { class: "count" }, String(total)));
  return new window.maplibregl.Marker({ element: node, ...(size === "number" ? { anchor: "center" } : { anchor: "bottom", offset: [0, -8] }) }).setLngLat([group[0].lon, group[0].lat]).addTo(map);
}
function draw() {
  const zoom = map.getZoom(), next = new Map(), box = map.getContainer(), size = zoom >= LARGE ? "large" : zoom >= PHOTOS ? "small" : "number";
  if (zoom >= FROM && list.length) {
    // All of them are grouped, not only those in view, so groups do not change while the map is dragged.
    const groups = cluster(list.map(p => ({ ...p, ...point(map.project([p.lon, p.lat])) })), GAP[size]);
    const seen = groups.filter(g => g[0].x > -EDGE && g[0].y > -EDGE && g[0].x < box.clientWidth + EDGE && g[0].y < box.clientHeight + EDGE);
    seen.forEach((g, i) => {
      const as = i < MOST ? size : "number", key = [as, g[0].issue.id, g.length, g.reduce((n, p) => n + p.open, 0)].join("|"), old = drawn.get(key);
      next.set(key, old || pin(g, as));
    });
  }
  for (const [key, marker] of drawn) if (!next.has(key)) marker.remove();
  drawn = next;
}
const point = ({ x, y }) => ({ x, y });
