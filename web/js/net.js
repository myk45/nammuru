/* Which records to follow on the public relays, and how to publish mine. */
import { KIND, geohash, nextTerms, parse } from "./core.js";
import { NS, RELAYS, TESTING } from "./config.js";
import { me, sign } from "./account.js";
import { myName, records, seen, slot, take } from "./store.js";
import { Link, readAll } from "./relay.js";

const OWN = NS + ":own";             // extra tag on claims, so a flood of reports cannot push them out of view
const OVERLAP = 3600;                // clocks differ, so a live feed starts an hour back
const CHECK_EVERY = 2000, AWAY = 3000, FIRST_TRY = 4000, SECOND_TRY = 9000;
const base = () => ({ kinds: [KIND], "#t": [NS] });
const now = () => Math.floor(Date.now() / 1000);

const areas = new Set();             // values of the "g" tag being followed
const history = new Map();           // filter as text -> filter, each read once per relay
const complete = new Set();          // relay + filter already read to the end
let aliveAt = now();                 // when a relay was last known to be connected

const links = RELAYS.map(url => new Link(url, l => { listen(l); history.forEach((f, k) => read(l, k, f)); }));

/* The live feed is one subscription per relay, replaced when what we follow changes. */
function listen(link) {
  const filters = [{ authors: [me] }, { "#p": [me] }, ...(areas.size ? [{ "#g": [...areas] }] : [])];
  const old = link.feed, relay = link.relay;
  link.feed = relay.subscribe(filters.map(f => ({ ...base(), ...f, since: aliveAt - OVERLAP })), {
    alreadyHaveEvent: id => seen.has(id), onevent: take, oneose: () => {}, onclose: () => {} });
  if (old && old.relay === relay) old.close();
}
const reading = new Map();
function read(link, key, filter) {
  const id = link.url + key;
  if (complete.has(id)) return Promise.resolve();
  const busy = reading.get(id);
  if (busy && busy.relay === link.relay) return busy.done;
  const done = link.ready.then(relay => readAll(relay, filter, seen, take)).then(all => { if (all) complete.add(id); }, () => { /* read again after reconnecting */ })
    .finally(() => { if (reading.get(id) && reading.get(id).done === done) reading.delete(id); });
  reading.set(id, { relay: link.relay, done });
  return done;
}
/* Resolves when every reachable relay has sent everything that matches. */
function readHistory(filter) {
  const f = { ...base(), ...filter }, key = JSON.stringify(f);
  history.set(key, f);
  return Promise.all(links.map(l => read(l, key, f)));
}
const relisten = () => links.forEach(l => { if (l.relay.connected) listen(l); });

export function followCells(cells) {
  const fresh = [...new Set(cells)].filter(c => !areas.has(c));
  if (!fresh.length) return;
  fresh.forEach(c => areas.add(c));
  readHistory({ "#t": [OWN], "#g": fresh });
  readHistory({ "#g": fresh });
  relisten();
}
// Votes and edits of contacts belong to a whole city, since one engineer covers many map cells.
export const contactArea = city => "contacts-" + city;
export const followContacts = city => followCells([contactArea(city)]);
/* Ask for the claims on one place directly. This finds them however busy the area is. */
export const readClaims = ids => readHistory({ "#d": ids.map(id => `${NS}:own:${id}`) });
export function followMe() {
  relisten();
  return Promise.all([readHistory({ authors: [me] }), readHistory({ "#p": [me] })]);
}

/* ---------- staying connected ---------- */
let generation = 0;
function restart() { generation++; links.forEach(l => l.restart()); }
setInterval(() => {
  if (document.visibilityState === "hidden") return;
  if (links.some(l => l.relay.connected)) aliveAt = now();
  links.forEach(l => l.check());
}, CHECK_EVERY);
// A phone that slept can hold sockets that look open but are dead.
let left = 0;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") left = Date.now();
  else if (left && Date.now() - left > AWAY) restart();
});
addEventListener("online", restart);

/* ---------- publishing ---------- */
export class ClockError extends Error {}
const limit = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

/* Saved once any relay accepts it. d names the slot: a newer record of mine in the same slot replaces the older. */
export async function publish({ d, type, area, content, to, tags = [] }) {
  const prev = slot(me, d), at = Math.max(now(), prev ? prev.at + 1 : 0);
  const all = [["d", d], ["t", NS], ["g", area], ...tags];
  if (to) all.push(["p", to]);
  if (TESTING) all.push(["expiration", String(now() + 86400)]);
  const ev = sign({ kind: KIND, created_at: at, tags: all, content: JSON.stringify({ v: 2, type, ...content }) });
  if (!parse(ev, Date.now() / 1000, NS)) throw new ClockError("record refused by our own rules");
  const put = ms => Promise.any(links.map(l => limit(l.publish(ev), ms)));
  const before = generation;
  try { await put(FIRST_TRY); }
  catch (e) { if (generation === before) restart(); await put(SECOND_TRY); }
  take(ev);
}

/* ---------- one function for each thing a person can do ---------- */
const about = p => ({ place: p.id, title: p.title, name: myName(), lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) });
const cell = p => geohash(p.lat, p.lon, 4);
function holding(type, p) {
  const d = `${NS}:own:${p.id}`;
  return publish({ d, type, area: cell(p), tags: [["t", OWN]], content: { ...about(p), terms: nextTerms(slot(me, d), now()) } });
}
export const claim = p => holding("own", p);
/* The claim may sit on another piece of the same road, so release every one of mine it covers. */
export async function release(p, same) {
  const mine = [...records.values()].filter(r => r.type === "own" && r.by === me && same(r.place));
  await Promise.all(mine.map(r => holding("release", { ...p, id: r.place })));
}
/* key stays the same when a failed report is retried, so it is never posted twice. */
export const report = (p, key, { text, issues, img }) =>
  publish({ d: `${NS}:upd:${p.id}:${key}`, type: "update", area: cell(p), content: { ...about(p), text, issues, img: img || undefined } });
export const withdraw = (p, r) => publish({ d: r.d, type: "gone", area: cell(p), content: { ...about(p), place: r.place } });
const mark = (type, p, r, more) => publish({ d: `${NS}:${type}:${r.id}`, type, area: cell(p), content: { ...about(p), ref: r.id, ...more } });
export const resolve = (p, r) => mark("fixed", p, r);
// A corrected number keeps the day the ticket was first raised.
export const ticket = (p, r, no) => mark("ticket", p, r, { no, since: r.ticket ? r.ticket.since : now() });
/* One entry in an issue's history. key tells entries apart. */
export const step = (p, r, key, { how, who, result, text, when }) =>
  publish({ d: `${NS}:step:${r.id}:${key}`, type: "step", area: cell(p), content: { ...about(p), ref: r.id, how, who, result, text, when } });
export const removeStep = (p, r, s) => publish({ d: s.d, type: "step", area: cell(p), content: { ...about(p), ref: r.id } });
export const flag = (p, r) => mark("report", p, r);
export const vote = (p, contact, ok) =>
  publish({ d: `${NS}:contact:${contact}`, type: "contact", area: contactArea(p.city), content: { ...about(p), contact, ok } });
/* claimed is the id my claim on this place uses. No details means the correction is withdrawn. */
export const editContact = (p, claimed, contact, details) =>
  publish({ d: `${NS}:edit:${claimed}:${contact}`, type: "edit", area: contactArea(p.city), content: { ...about(p), place: claimed, contact, ...details } });
export const sendMessage = (peer, box) =>
  publish({ d: `${NS}:msg:${peer}:${Date.now()}`, type: "msg", area: "msg", to: peer, content: { to: peer, box } });
