/* Game mode (experimental): open problems are monsters on the map. Only a real fix defeats one.
   It draws on its own layer and only reads records, so turning it off leaves the app as it was. */
import { area, issues } from "./core.js";
import { BRIDGE } from "./config.js";
import { $, btn, el, plural } from "./dom.js";
import { hidden, onChange, records } from "./store.js";
import * as map from "./map.js";
import * as places from "./places.js";
import * as sheet from "./sheet.js";
import * as storage from "./storage.js";

const INK = "#14213d", KERB = "#ffc914", FULL = 10, LOW = 1;
const FRAME = 1000 / 30, SIZE = 30, MOST = 40, FAR = 12;     // zoomed out further than FAR, monsters are not drawn
const DAY = 86400, WEEK = 7 * DAY, FRESH = 300;              // only changes this recent, in seconds, are acted out
const KINDS = { pothole: "Potholasura", rat: "Kachra Rat", ghost: "Andhera Ghost" };
const KIND = { Garbage: "rat", Sewage: "rat", "Open drain": "rat", Waterlogging: "rat", Toilet: "rat", Streetlight: "ghost", Lighting: "ghost" };
const MOVES = [["Call the engineer", 3, "Called!"], ["Raise a ticket", 3, "Ticket!"], ["Follow up", 3, "Again!"]];
const now = () => Date.now() / 1000;
// Phones also ask for this in battery saver, so the game still moves then, only without the shaking.
const still = matchMedia("(prefers-reduced-motion: reduce)");

let running = false, go = null, foes = new Map(), bits = [], words = [], canvas, g, hud, card, target = null, last = 0;

/* ---------- on or off ---------- */
const asked = new URLSearchParams(location.search).get("game");   // a link with ?game=1 starts it, ?game=0 stops it
if (asked === "1" || asked === "0") storage.set("game", asked);
export const on = () => { const s = storage.get("game"); return s === null ? !!BRIDGE : s === "1"; };
export async function set(yes) {
  storage.set("game", yes ? "1" : "0");
  const q = new URLSearchParams(location.search);
  q.delete("game"); history.replaceState(null, "", location.pathname + (String(q) && "?" + q) + location.hash);
  if (yes) await start(); else stop();
}
/* screens: the app's own way to open a place. */
export function setup(screens) {
  go = screens;
  map.onTap(q => running && tap(q));
  map.onMove(() => { if (running) label(); });
  onChange(() => { if (running) sync(); });
  return on() ? start() : null;
}
async function start() {
  if (running) return;
  running = true;
  canvas = el("canvas", { id: "game", "aria-hidden": "true" }); g = canvas.getContext("2d"); map.cover(canvas);
  hud = el("div", { id: "hunt" }, el("button", { type: "button", class: "next", on: { click: next } }), el("button", { type: "button", class: "exit", on: { click: () => set(false) } }, "Exit game"));
  card = el("section", { id: "foe", hidden: true, "aria-label": "Monster" });
  document.body.append(hud, card);
  sync(); requestAnimationFrame(frame);
  await practice();
}
function stop() {
  running = false; foes.clear(); bits = []; words = []; target = null;
  for (const n of [canvas, hud, card]) n.remove();
}

/* ---------- the monsters ---------- */
function spawn(id, m) { const f = { id, off: 0, born: performance.now() + foes.size * 180, hurt: 0, flat: 0, roll: null, ...m }; foes.set(id, f); return f; }
/* A path along the road, for the roller. Other places have none. */
function pathOf(place, lon, lat) {
  const p = places.find(place);
  if (!p || p.type !== "line") return null;
  const near = l => Math.min(...l.map(c => Math.hypot(c[0] - lon, c[1] - lat)));
  return p.lines.reduce((a, b) => near(b) < near(a) ? b : a);
}
// A ticket hurts a monster once, and work on it counts once a day, so tapping again and again does nothing.
const health = r => Math.max(LOW, FULL - (r.ticket ? 3 : 0) - Math.min(5, new Set(r.steps.map(s => Math.floor(s.at / DAY))).size));
function sync() {
  const t = now(), open = area(records, places.canonical, () => true, hidden, t).issues, alive = new Set(), count = new Map();
  for (const r of open) {
    alive.add(r.id);
    const k = places.canonical(r.place), n = count.get(k) || 0, hp = health(r), old = foes.get(r.id);
    count.set(k, n + 1);
    const off = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 58;     // several on one road stand side by side
    if (!old) { spawn(r.id, { real: true, r, kind: KIND[r.issues[0]] || "pothole", lon: r.lon, lat: r.lat, place: r.place, title: r.title, at: r.at, hp, off }); continue; }
    const latest = Math.max(r.ticket ? r.ticket.at : 0, ...r.steps.map(s => s.at));
    if (hp < old.hp && t - latest < FRESH) hit(old, r.ticket && !old.r.ticket ? "Ticket!" : "Hit!");
    Object.assign(old, { r, hp });
    if (!old.roll) old.off = off;
  }
  for (const f of [...foes.values()]) {
    if (!f.real || alive.has(f.id) || f.roll) continue;
    const was = issues(records, id => places.canonical(id) === places.canonical(f.place), hidden).find(r => r.id === f.id);
    if (was && was.fix && t - was.fix.at < FRESH) defeat(f); else foes.delete(f.id);
  }
  label(); if (target) show(target);
}
function hit(f, text) { f.hurt = performance.now(); say(f, text); burst(f, KERB, 12); }
function defeat(f) {
  f.path = pathOf(f.place, f.lon, f.lat);
  f.roll = performance.now(); f.hp = 0;
  label();
}

/* ---------- practice: made-up monsters that exist only on this screen ---------- */
async function practice() {
  const c = map.center();
  if (!places.inPack(c.lng, c.lat)) map.jump(77.5946, 12.9716, 16); else if (map.zoom() < 15) map.jump(c.lng, c.lat, 16);
  await map.refresh();
  if (!running) return;
  for (const f of [...foes.values()]) if (!f.real) foes.delete(f.id);
  const w = innerWidth, h = innerHeight, spots = [];
  for (const p of map.visible()) if (p.type === "line" && p.kind === "road") for (const l of p.lines) for (const [lon, lat] of l) {
    const q = map.at(lon, lat);
    if (q.x > 55 && q.x < w - 55 && q.y > 210 && q.y < h - 290) spots.push({ p, lon, lat, q, d: Math.hypot(q.x - w / 2, q.y - h * 0.42) + (p.title === "Unnamed road" ? 150 : 0) });
  }
  spots.sort((a, b) => a.d - b.d);
  const chosen = [];
  for (const gap of [130, 80, 40]) for (const s of spots) if (chosen.length < 3 && chosen.every(o => Math.hypot(o.q.x - s.q.x, o.q.y - s.q.y) > gap)) chosen.push(s);
  chosen.forEach((s, i) => spawn("practice" + i, { real: false, kind: Object.keys(KINDS)[i], lon: s.lon, lat: s.lat, place: s.p.id, title: s.p.title, at: now() - [2, 9, 5][i] * WEEK, hp: FULL, moves: new Set() }));
  label();
}

/* ---------- buttons and the card ---------- */
const living = () => [...foes.values()].filter(f => !f.roll);
const near = f => { const q = map.at(f.lon, f.lat); return q.x > 0 && q.y > 0 && q.x < innerWidth && q.y < innerHeight; };
function label() {
  const here = living().filter(near).length, all = living().length;
  hud.firstChild.textContent = here ? `${plural(here, "monster")} here` : all ? "Find a monster" : "Play a practice round";
}
let turn = 0;
function next() {
  const all = living().sort((a, b) => a.real - b.real || (a.id < b.id ? -1 : 1));
  if (!all.length) return practice();
  const f = all[turn++ % all.length];
  sheet.close(); map.ease(f.lon, f.lat, Math.max(map.zoom(), 16)); show(f);
}
function show(f) {
  target = f;
  const old = Math.floor((now() - f.at) / WEEK), age = old ? plural(old, "week") + " old" : "New this week";
  const bar = el("i"); bar.style.width = f.hp / FULL * 100 + "%";
  const left = f.real ? [] : MOVES.filter((m, i) => !f.moves.has(i));
  card.replaceChildren(
    el("button", { type: "button", class: "shut", "aria-label": "Close", on: { click: shut } }, "×"),
    el("h2", {}, KINDS[f.kind]), el("p", { class: "sub" }, `${f.real ? f.r.issues.join(", ") || "Problem" : "Practice, not a real report"}. ${f.title}. ${age}`),
    el("div", { class: "life", role: "img", "aria-label": `Health ${f.hp} out of ${FULL}` }, bar),
    ...(f.real ? [el("p", {}, "A ticket or a logged call hurts it. Only a real fix defeats it."), el("div", { class: "row" }, btn("Fight it", "main", () => { shut(); go.place(f); }))]
      : left.length ? [el("div", { class: "row" }, left.map(m => btn(m[0], "", () => { f.moves.add(MOVES.indexOf(m)); f.hp -= m[1]; hit(f, m[2]); show(f); })))]
        : [el("p", {}, "It is weak now. Only a real fix can finish it."), el("div", { class: "row" }, btn("The city fixed it", "main", () => { shut(); defeat(f); }))]));
  card.hidden = false;
}
function shut() { target = null; card.hidden = true; }
function cleared() {
  card.replaceChildren(el("h2", {}, "All three are gone!"), el("p", {}, "Real monsters stand where people reported real problems. Own a road and get them fixed."),
    el("div", { class: "row" }, btn("Got it", "main", shut), btn("Play again", "", () => { shut(); practice(); })));
  target = null; card.hidden = false;
}
/* True if the tap was meant for a monster. */
function tap(q) {
  const f = map.zoom() < FAR ? null : living().map(f => ({ f, d: f.seen ? Math.hypot(f.seen.x - q.x, f.seen.y - SIZE * 0.7 - q.y) : Infinity })).filter(x => x.d < SIZE * 1.1).sort((a, b) => a.d - b.d)[0];
  if (!f) { shut(); return false; }
  sheet.close(); show(f.f);
  return true;
}
export const peek = () => [...foes.values()].map(f => ({ id: f.id, real: f.real, kind: f.kind, hp: f.hp, rolling: !!f.roll, x: f.seen && f.seen.x, y: f.seen && f.seen.y - SIZE * 0.7 }));

/* ---------- moving ---------- */
/* The point `d` pixels along the road from the monster, and which way the road runs there. */
function along(f, d) {
  const c = map.at(f.lon, f.lat);
  if (!f.path) return { x: c.x + d, y: c.y };
  const pts = f.path.map(p => map.at(p[0], p[1]));
  if (pts[0].x > pts[pts.length - 1].x) pts.reverse();       // always drive to the right, so the driver is upright
  let i = 0;
  pts.forEach((p, n) => { if (Math.hypot(p.x - c.x, p.y - c.y) < Math.hypot(pts[i].x - c.x, pts[i].y - c.y)) i = n; });
  const step = d < 0 ? -1 : 1;
  let left = Math.abs(d), at = pts[i];
  for (; pts[i + step]; i += step) {
    const b = pts[i + step], L = Math.hypot(b.x - at.x, b.y - at.y);
    if (L >= left) return { x: at.x + (b.x - at.x) * left / (L || 1), y: at.y + (b.y - at.y) * left / (L || 1) };
    left -= L; at = b;
  }
  return { x: at.x + step * left, y: at.y };                 // the road ended: carry on straight
}
function say(f, text) { if (f.seen) words.push({ x: f.seen.x, y: f.seen.y - SIZE * 2, text, t: performance.now() }); }
function burst(f, colour, n) {
  if (!f.seen) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 3; bits.push({ x: f.seen.x, y: f.seen.y - SIZE * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, r: 2 + Math.random() * 3, colour, life: 1 }); }
}

const ROLL = 2800, REACH = 190;      // how long the roller takes, and how far it starts from the monster
function frame(t) {
  if (!running) return;
  requestAnimationFrame(frame);
  if (t - last < FRAME || document.hidden) return;
  last = t;
  const w = canvas.clientWidth, h = canvas.clientHeight, s = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * s) || canvas.height !== Math.round(h * s)) { canvas.width = Math.round(w * s); canvas.height = Math.round(h * s); }
  g.setTransform(s, 0, 0, s, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = "round";
  if (map.zoom() >= FAR) {
    const list = [];
    for (const f of foes.values()) {
      const c = map.at(f.lon, f.lat);
      if (f.off) { if (f.path === undefined) f.path = pathOf(f.place, f.lon, f.lat) || undefined; f.seen = along(f, f.off); } else f.seen = { x: c.x, y: c.y };
      if (f.roll || (f.seen.x > -60 && f.seen.x < w + 60 && f.seen.y > -20 && f.seen.y < h + 80)) list.push(f);
    }
    list.sort((a, b) => a.seen.y - b.seen.y);
    for (const f of list.slice(0, MOST)) monster(f, t);
    for (const f of list) if (f.roll) roller(f, t);
  }
  bits = bits.filter(b => { b.x += b.vx; b.y += b.vy; b.vy += 0.18; b.life -= 0.035; g.globalAlpha = Math.max(0, b.life); dot(b.x, b.y, b.r, b.colour); return b.life > 0; });
  words = words.filter(o => {
    const a = (t - o.t) / 1300;
    g.globalAlpha = Math.max(0, Math.min(1, 2 - a * 2)); g.font = "800 20px system-ui,sans-serif"; g.textAlign = "center"; g.lineWidth = 5; g.strokeStyle = "#fff"; g.fillStyle = INK;
    g.strokeText(o.text, o.x, o.y - a * 34); g.fillText(o.text, o.x, o.y - a * 34);
    return a < 1;
  });
  g.globalAlpha = 1;
}

/* ---------- drawing ---------- */
function dot(x, y, r, colour) { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
function shape(fill, draw, line = 2.5) { g.beginPath(); draw(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.lineWidth = line; g.strokeStyle = INK; g.stroke(); } }
const pop = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;      // overshoots a little, then settles
function monster(f, t) {
  const weeks = Math.min(10, Math.max(0, (now() - f.at) / WEEK)), born = pop((t - f.born) / 450);
  if (born <= 0) return;
  const k = born * (1 + weeks * 0.05) * (map.zoom() < 14 ? 0.6 : 1), hurt = Math.max(0, 1 - (t - f.hurt) / 500), beat = Math.sin(t / 260 + f.lon * 1e5);
  // Every couple of seconds it jumps, each monster at its own moment.
  const hop = f.flat ? 0 : Math.max(0, Math.sin(((t + Math.abs(f.lat * 1e7)) % 2100) / 450 * Math.PI)) * (((t + Math.abs(f.lat * 1e7)) % 2100) < 450 ? 20 : 0);
  let tall = 1 + beat * 0.09 + hop * 0.006, wide = 1 - beat * 0.09;
  if (f.flat) { const d = (t - f.flat) / 1000; if (d > 1.6) return; tall = 0.12; wide = 1.5; g.globalAlpha = Math.max(0, Math.min(1, 1.6 - d)); }
  g.save(); g.translate(f.seen.x + (hurt && !still.matches ? Math.sin(t / 18) * 7 * hurt : 0), f.seen.y);
  g.fillStyle = "#14213d44"; g.beginPath(); g.ellipse(0, 0, SIZE * 0.8 * k, SIZE * 0.26 * k, 0, 0, 7); g.fill();
  g.translate(0, -hop * k); g.rotate(f.flat ? 0 : Math.sin(t / 520 + f.lat * 1e5) * 0.09); g.scale(k * wide, k * tall);
  ({ pothole, rat, ghost })[f.kind](beat, t);
  face(f.kind, weeks, hurt, (t + f.lat * 1e6) % 3400 < 130);
  g.restore(); g.globalAlpha = 1;
  if (f.flat || f.roll || map.zoom() < 14) return;
  const top = f.seen.y - SIZE * 1.95 * k, x = f.seen.x - 22;
  g.fillStyle = INK; g.fillRect(x - 2, top - 2, 48, 9); g.fillStyle = "#fff"; g.fillRect(x, top, 44, 5); g.fillStyle = f.hp > 6 ? "#d7263d" : f.hp > 3 ? "#f57c00" : "#0b7a4b"; g.fillRect(x, top, 44 * f.hp / FULL, 5);
  if (!f.real) { g.font = "700 11px system-ui,sans-serif"; g.textAlign = "center"; g.lineWidth = 3; g.strokeStyle = "#fff"; g.fillStyle = INK; g.strokeText("Practice", f.seen.x, f.seen.y + 18); g.fillText("Practice", f.seen.x, f.seen.y + 18); }
}
/* Climbing out of its own hole, arms on the edge. */
function pothole(beat) {
  shape("#2a2f3a", () => g.ellipse(0, -1, 29, 9, 0, 0, 7));
  shape("#6b7280", () => { g.moveTo(-20, 0); g.lineTo(-23, -22); g.lineTo(-14, -38); g.lineTo(-3, -34); g.lineTo(6, -43); g.lineTo(18, -33); g.lineTo(23, -16); g.lineTo(20, 0); g.closePath(); });
  g.strokeStyle = "#3b4150"; g.lineWidth = 2; g.beginPath(); g.moveTo(6, -43); g.lineTo(3, -36); g.lineTo(8, -32); g.moveTo(-23, -20); g.lineTo(-17, -17); g.stroke();
  for (const s of [-1, 1]) shape("#6b7280", () => g.ellipse(s * 26, -4 - beat * 2 * s, 7, 6, 0, 0, 7));
}
function rat(beat) {
  g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(16, -5); g.quadraticCurveTo(38, 0, 34, -20 - beat * 6); g.stroke();
  g.strokeStyle = "#e79aa5"; g.lineWidth = 3; g.stroke();
  shape("#2f7d4f", () => { g.moveTo(8, -36); g.quadraticCurveTo(34, -32, 27, -8); g.lineTo(8, -4); g.closePath(); });      // its bag of garbage
  for (const s of [-1, 1]) { shape("#9c8872", () => g.arc(s * 13, -39, 9, 0, 7)); dot(s * 13, -39, 4.5, "#e79aa5"); }
  shape("#9c8872", () => { g.moveTo(-19, 0); g.quadraticCurveTo(-25, -40, 0, -41); g.quadraticCurveTo(25, -40, 19, 0); g.closePath(); });
  g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); for (const s of [-1, 1]) for (const y of [-19, -14]) { g.moveTo(s * 9, -16); g.lineTo(s * 24, y); } g.stroke();
}
function ghost(beat, t) {
  const y = -7 - beat * 3;
  shape("#c9d2f5", () => { g.moveTo(-20, y); g.lineTo(-20, y - 22); g.arc(0, y - 22, 20, Math.PI, 0); g.lineTo(20, y); for (let i = 0; i < 4; i++) g.quadraticCurveTo(15 - i * 10, y + (i % 2 ? 9 : -7), 10 - i * 10, y); g.closePath(); });
  g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(25, 0); g.lineTo(25, -44); g.quadraticCurveTo(25, -52, 14, -51); g.stroke();
  shape(t % 1900 < 160 ? KERB : "#5a6478", () => g.arc(13, -48, 5, 0, 7), 2);      // the lamp it broke flickers
}
function face(kind, weeks, hurt, blink) {
  const y = kind === "ghost" ? -30 : -25, brow = 2 + weeks * 0.5;
  for (const s of [-1, 1]) {
    if (hurt) { g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(s * 12, y - 4); g.lineTo(s * 5, y); g.lineTo(s * 12, y + 4); g.stroke(); continue; }
    if (blink) { g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(s * 4, y); g.lineTo(s * 13, y); g.stroke(); } else { shape("#fff", () => g.arc(s * 8, y, 6, 0, 7), 2); dot(s * 7, y + 1, 2.8, INK); }
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(s * 14, y - 7 - brow); g.lineTo(s * 3, y - 6); g.stroke();
  }
  shape("#7a1626", () => { if (hurt) g.arc(0, y + 14, 4.5, 0, 7); else { g.moveTo(-9, y + 11); g.quadraticCurveTo(0, y + 8, 9, y + 11); g.quadraticCurveTo(0, y + 21, -9, y + 11); } }, 2);
  if (!hurt) for (const s of [-1, 1]) shape("#fff", () => { g.moveTo(s * 6, y + 10); g.lineTo(s * 4.5, y + 15); g.lineTo(s * 2.5, y + 9.5); g.closePath(); }, 1);
}
function roller(f, t) {
  const p = (t - f.roll) / ROLL, d = -REACH + Math.min(1, p) * REACH * 2, c = along(f, d + f.off);
  // Fresh asphalt behind it, fading once it has gone.
  g.globalAlpha = p < 1 ? 0.85 : Math.max(0, 0.85 * (1.6 - p) / 0.6);
  const trail = []; for (let x = -REACH; x <= d; x += 8) trail.push(along(f, x + f.off));
  for (const [colour, width, dash] of [["#3b4150", 15, []], [KERB, 2, [9, 9]]]) { g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); trail.forEach((q, i) => g[i ? "lineTo" : "moveTo"](q.x, q.y)); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1;
  if (!f.flat && d > -26) { f.flat = t; burst(f, "#9aa3b5", 22); burst(f, KERB, 14); say(f, "Fixed!"); }
  if (p < 1) {
    const jolt = Math.sin(t / 45) * 0.8, turn = t / 170;
    g.save(); g.translate(c.x, c.y + jolt);
    shape(KERB, () => g.roundRect(-34, -30, 44, 18, 4)); shape("#dff1ff", () => g.rect(-26, -52, 24, 22)); shape(KERB, () => g.roundRect(-31, -58, 34, 7, 3));
    dot(-14, -41, 5, "#a5673f"); shape("#f57c00", () => g.arc(-14, -43, 5.5, Math.PI, 0), 1.5);      // the driver, in a helmet
    for (const [x, r, col] of [[-24, 11, "#5a6478"], [17, 16, "#aab3c5"]]) { shape(col, () => g.arc(x, -r + 2, r, 0, 7), 3); g.lineWidth = 2; g.beginPath(); for (const a of [0, 1.57]) { g.moveTo(x - Math.cos(turn + a) * r * 0.6, -r + 2 - Math.sin(turn + a) * r * 0.6); g.lineTo(x + Math.cos(turn + a) * r * 0.6, -r + 2 + Math.sin(turn + a) * r * 0.6); } g.stroke(); }
    shape(null, () => { g.moveTo(8, -24); g.lineTo(17, -14); }, 4);
    g.restore();
  }
  if (p > 1.6) {
    foes.delete(f.id); label();
    if (!f.real && ![...foes.values()].some(x => !x.real)) cleared();
  }
}
