/* Pure rules: no DOM, no network, no storage. Covered by tests/test.html. */
import { PHOTO_CHECK } from "./flags.js";

export const KIND = 30078;            // NIP-78 application data
export const MAX = 500;
// Photos may only come from these hosts, so a post cannot point phones at a tracker.
export const PHOTO_SCHEME = "https://";
export const HOSTS = ["blossom.primal.net", "nostr.download", "nostr.media", "cdn.nostrcheck.me", "files.sovbit.host"];
// How much each open problem takes off a score of 10.
export const WEIGHT = { "Pothole": 3, "Open drain": 3, "Sewage": 3, "Waterlogging": 2, "Broken footpath": 2, "Streetlight": 2, "Lighting": 2, "Garbage": 2,
  "Fallen tree": 2, "Encroachment": 2, "Broken fence": 1, "No shelter": 2, "Broken seat": 1, "No signboard": 1, "Broken equipment": 2, "Plants dying": 1, "Locked gate": 2, "Toilet": 2, "Other": 1 };
// What can be logged in an issue's history: how someone was contacted, and what came of it.
export const HOW = ["Called", "Sent WhatsApp to", "Sent SMS to", "Emailed", "Visited", "Note"];
export const RESULT = ["No answer", "Wrong number", "Replied", "Promised to fix it", "Refused", "Work started", ""];
const LAUNCH = 1798087699;     // the last reset. Everything from before it is ignored: see reset.js
// From this moment a report or a fix needs a photo. Older ones stay as they are.
export const PHOTO_FROM = 1798086000;
// Only this key can say what the photo check found. Its secret half is kept with the checker: see tools/check_photos.mjs.
export const CHECKER = "15fe1e33b830109127ed3999d1cabd55dcae58a9b76750cce178dac1739010f4";
export const VERDICT = ["yes", "no", "unsure"];

const GH = "0123456789bcdefghjkmnpqrstuvwxyz";
export function geohash(lat, lon, len) {
  let a = [-90, 90], o = [-180, 180], h = "", even = true, bit = 0, ch = 0;
  while (h.length < len) {
    const r = even ? o : a, v = even ? lon : lat, m = (r[0] + r[1]) / 2;
    ch = ch * 2 + (v >= m ? 1 : 0);
    if (v >= m) r[0] = m; else r[1] = m;
    even = !even;
    if (++bit === 5) { h += GH[ch]; bit = ch = 0; }
  }
  return h;
}
/* Every geohash-4 cell (~39 x 20 km) touching a box; the unit of subscription. */
export function cells(w, s, e, n) {
  const out = new Set(), dx = 360 / 1024, dy = 180 / 1024;
  for (let y = s; ; y += dy) {
    const yy = Math.min(y, n);
    for (let x = w; ; x += dx) { out.add(geohash(yy, Math.min(x, e), 4)); if (x >= e) break; }
    if (y >= n) break;
  }
  return [...out];
}

/* Reddit-style name derived from the public key. */
const A = "Quiet Sunny Brisk Kind Steady Bold Early Gentle Lucky Bright Patient Swift Humble Merry Sturdy Curious".split(" ");
const B = "Gulmohar Jacaranda Myna Banyan Kite Tabebuia Peepal Parakeet Jasmine Barbet Mongoose Neem Koel Lotus Squirrel Rosewood".split(" ");
export function autoName(pk) {
  const n = parseInt(pk.slice(0, 8), 16);
  return A[n & 15] + B[(n >> 4) & 15] + String((n >>> 8) % 1000).padStart(3, "0");
}

export const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, n);
// Each check insists on a string: a list such as ["way/1"] would otherwise pass a pattern test.
const matches = re => v => typeof v === "string" && re.test(v);
const isHex = matches(/^[0-9a-f]{64}$/), isPlace = matches(/^(way|node|relation)\/\d{1,14}$/);
const isContact = matches(/^\d{10,12}$/);
const isProblem = v => typeof v === "string" && Object.hasOwn(WEIGHT, v);

function body(c) {
  let text = clean(c.text, MAX), issues = Array.isArray(c.issues) ? [...new Set(c.issues)].filter(isProblem).slice(0, 8) : null;
  if (!issues) {                 // posts from 0.1 look like "Pothole, Garbage: details"
    const [head, ...rest] = text.split(": "), got = head.split(", ");
    issues = got.every(isProblem) ? got : [];
    if (issues.length) text = rest.join(": ");
  }
  const g = c.img, at = g && Array.isArray(g.at) ? g.at.filter(h => HOSTS.includes(h)).slice(0, 3) : [];
  return { text, issues, img: at.length && isHex(g.sha) ? { sha: g.sha, at } : null };
}
export const photoURL = (img, i = 0) => PHOTO_SCHEME + `${img.at[i]}/${img.sha}.jpg`;

/* Past periods of ownership, as [from, to]. A person has one ownership slot per place, so a
   release or a new claim overwrites the last one; the periods it covered travel along in the record. */
const MAX_TERMS = 20;
function terms(c, at) {
  if (!Array.isArray(c.terms)) return c.type === "release" ? [[0, at]] : [];   // releases from 0.4 and older carry none
  return c.terms.filter(t => Array.isArray(t) && t.length === 2 && t.every(Number.isInteger) && t[0] <= t[1] && t[1] <= at).slice(-MAX_TERMS);
}
/* The periods to carry in my next own or release record, given my last one for that place. */
export function nextTerms(prev, now) {
  if (!prev) return [];
  return (prev.type === "own" ? [...prev.terms, [prev.at, Math.max(now, prev.at)]] : prev.terms).slice(-MAX_TERMS);
}

/* When something happened, if that was before it was written down. Never later, and at most a year earlier. */
const happened = (t, at) => Number.isInteger(t) && t <= at && t >= at - 366 * 86400 ? t : at;

export const needsPhoto = r => (r.type === "update" || r.type === "fixed") && r.at >= PHOTO_FROM;
/* Relay data is untrusted: return a checked record or null. */
export function parse(ev, now, ns) {
  try {
    if (ev.kind !== KIND || ev.content.length > 4000) return null;
    if (!ev.tags.some(t => t[0] === "t" && t[1] === ns)) return null;
    const d = (ev.tags.find(t => t[0] === "d") || [])[1] || "", c = JSON.parse(ev.content);
    if (ev.created_at > now + 600 || ev.created_at < LAUNCH) return null;
    if (c.type === "msg" || c.type === "wrong") {   // private: only the two people can read the box
      if (!isHex(c.to) || c.to === ev.pubkey || typeof c.box !== "string" || !d.startsWith(`${ns}:${c.type}:${c.to}:`)) return null;
      return { id: ev.id, by: ev.pubkey, at: ev.created_at, d, type: c.type, to: c.to, box: c.box };
    }
    if (!isPlace(c.place) || !["own", "release", "update", "gone", "fixed", "ticket", "report", "contact", "step", "check"].includes(c.type)) return null;
    // One slot per person per place, so a later release replaces the claim.
    if ((c.type === "own" || c.type === "release") && d !== ns + ":own:" + c.place) return null;
    if ((c.type === "update" || c.type === "gone") && !d.startsWith(ns + ":upd:" + c.place + ":")) return null;
    const ref = isHex(c.ref) ? c.ref : "";
    if (["fixed", "ticket", "report", "check"].includes(c.type) && (!ref || d !== `${ns}:${c.type}:${ref}`)) return null;
    if (c.type === "check" && (ev.pubkey !== CHECKER || !VERDICT.includes(c.verdict))) return null;
    if (c.type === "contact" && (!isContact(c.contact) || typeof c.ok !== "boolean" || d !== `${ns}:contact:${c.contact}`)) return null;
    if (c.type === "step" && (!ref || !d.startsWith(`${ns}:step:${ref}:`))) return null;
    const lat = Number(c.lat), lon = Number(c.lon);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
    const r = { id: ev.id, by: ev.pubkey, at: ev.created_at, d, type: c.type, place: c.place, lat, lon,
      title: clean(c.title, 120), name: clean(c.name, 30) || autoName(ev.pubkey), ...body(c), ref };
    if (needsPhoto(r) && !r.img) return null;
    if (c.type === "check") r.verdict = c.verdict;
    if (c.type === "contact") Object.assign(r, { contact: c.contact, ok: c.ok });
    if (c.type === "ticket") Object.assign(r, { no: clean(c.no, 30), since: happened(c.since, ev.created_at) });
    // An unknown or missing "how" means the entry was removed.
    if (c.type === "step") Object.assign(r, { how: HOW.includes(c.how) ? c.how : "", who: clean(c.who, 80), result: RESULT.includes(c.result) ? c.result : "", when: happened(c.when, ev.created_at) });
    if (c.type === "own" || c.type === "release") r.terms = terms(c, ev.created_at);
    return r;
  } catch (e) { return null; }
}

/* Keep only the newest record in each (author, slot). True if state changed. */
export function add(store, r) {
  const k = r.by + "|" + r.d, old = store.get(k);
  if (old && (old.at > r.at || (old.at === r.at && old.id <= r.id))) return false;
  store.set(k, r);
  return true;
}

const earlier = (a, b) => a.at < b.at || (a.at === b.at && a.id < b.id);
/* First active claim wins; ties break on event id so all devices agree. */
export function owners(store) {
  const m = new Map();
  for (const r of store.values()) {
    if (r.type !== "own") continue;
    const o = m.get(r.place);
    if (!o || earlier(r, o)) m.set(r.place, r);
  }
  return m;
}

/* What is inside a decrypted message. It is as untrusted as any other record. */
export function letter(text) {
  try {
    const c = JSON.parse(text), lat = Number(c.lat), lon = Number(c.lon), t = clean(c.text, MAX);
    if (!t || !isPlace(c.place) || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
    return { place: c.place, lat, lon, title: clean(c.title, 120), name: clean(c.name, 30), text: t };
  } catch (e) { return null; }
}

/* Reports for one place, newest first, each with its history steps, and its ticket and fix if there is one.
   Its author can add those, and so can whoever owned the place at that moment:
   the present owner since their claim, or an earlier owner for the time before it.
   A fix by the owner counts at once, and one by the author when the photo check agrees. Until then it is a `claim`.
   If the check finds that the photo does not show a fix, it does not count, whoever sent it. */
export function issues(store, same, hidden) { return issuesOf([...store.values()].filter(r => same(r.place)), hidden); }
function issuesOf(all, hidden) {
  const slots = all.filter(r => (r.type === "own" || r.type === "release") && !hidden(r));
  const owner = slots.filter(r => r.type === "own").reduce((a, b) => !a || earlier(b, a) ? b : a, null);
  const owned = f => owner && owner.at <= f.at ? f.by === owner.by : slots.some(s => s.by === f.by && s.terms.some(([from, to]) => from <= f.at && f.at <= to));
  const may = (f, r) => f.by === r.by || owned(f);
  const checks = new Map(all.filter(c => PHOTO_CHECK && c.type === "check").map(c => [c.ref, c.verdict])), check = r => checks.get(r.id) || "";
  // The date of a fix comes from the sender's device, so the date of the report decides as well.
  const counts = (f, r) => !(needsPhoto(f) || needsPhoto(r)) || (!!f.img && (!PHOTO_CHECK || check(f) === "yes" || (check(f) !== "no" && owned(f))));
  const fixes = r => {
    const list = all.filter(f => f.type === "fixed" && f.ref === r.id && may(f, r) && !hidden(f)).sort((a, b) => b.at - a.at).map(f => ({ ...f, check: check(f) }));
    const fix = list.find(f => counts(f, r)) || null;
    return { fix, claim: fix ? null : list.find(f => f.img) || null };
  };
  const mark = (type, r) => all.filter(f => f.type === type && f.ref === r.id && may(f, r)).sort((a, b) => b.at - a.at)[0] || null;
  return all.filter(r => r.type === "update" && !hidden(r)).map(r => ({ ...r, check: check(r), ticket: mark("ticket", r), ...fixes(r), steps: all.filter(s => s.type === "step" && s.ref === r.id && s.how && !hidden(s) && may(s, r)) })).sort((a, b) => b.at - a.at);
}
export const openIssues = (store, same, hidden) => issues(store, same, hidden).filter(r => !r.fix);

/* Places with an open problem that has a photo, newest first: [{ issue, open, lon, lat }], where open counts all open problems there. */
export function photoPlaces(store, canonical, hidden) {
  const groups = new Map();
  for (const r of store.values()) {
    if (!r.place) continue;
    const k = canonical(r.place);
    if (groups.has(k)) groups.get(k).push(r); else groups.set(k, [r]);
  }
  const out = [];
  for (const all of groups.values()) {
    if (!all.some(r => r.type === "update" && r.img)) continue;
    const open = issuesOf(all, hidden).filter(r => !r.fix), issue = open.find(r => r.img);
    if (issue) out.push({ issue, open: open.length, lon: issue.lon, lat: issue.lat });
  }
  return out.sort((a, b) => b.issue.at - a.issue.at);
}
/* Group points closer than gap to an earlier one, which leads the group. Points: { x, y } in pixels. Returns arrays of points. */
export function cluster(points, gap) {
  const grid = new Map(), out = [], at = (x, y) => x + "," + y;
  for (const p of points) {
    const cx = Math.floor(p.x / gap), cy = Math.floor(p.y / gap);
    let best = null, near = gap;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const g of grid.get(at(cx + i, cy + j)) || []) { const d = Math.hypot(g[0].x - p.x, g[0].y - p.y); if (d < near) { near = d; best = g; } }
    if (best) { best.push(p); continue; }
    const g = [p], k = at(cx, cy);
    out.push(g);
    if (grid.has(k)) grid.get(k).push(g); else grid.set(k, [g]);
  }
  return out;
}

/* A whole ward: the average score of the places someone owns or has reported on.
   While nobody owns anything there is no score, so a ward nobody looks after never appears perfect.
   `issues` lists what is still open, longest wait first. */
export function area(store, canonical, inside, hidden, now) {
  const groups = new Map();
  for (const r of store.values()) {
    if (!r.place || !["own", "release", "update", "fixed", "ticket", "check"].includes(r.type) || !inside(r)) continue;
    const k = canonical(r.place);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = { places: [], issues: [], open: 0, tickets: 0, resolved: 0, owned: 0, score: null };
  for (const [id, all] of groups) {
    const list = issuesOf(all, hidden), open = list.filter(r => !r.fix), own = all.find(r => r.type === "own" && !hidden(r));
    if (!own && !list.length) continue;
    out.places.push({ id, at: open[0] || own || list[0], open: open.length, score: score(open, now).n });
    out.issues.push(...open);
    out.open += open.length; out.tickets += open.filter(r => r.ticket).length; out.resolved += list.length - open.length; out.owned += own ? 1 : 0;
  }
  out.places.sort((a, b) => a.score - b.score || b.open - a.open);
  out.issues.sort((a, b) => a.at - b.at);
  if (out.owned) { const n = Math.round(out.places.reduce((s, p) => s + p.score, 0) / out.places.length); out.score = { n, label: label(n) }; }
  return out;
}
/* Is this point inside a GeoJSON MultiPolygon? */
export function inside(polygons, lon, lat) {
  const ring = r => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  return polygons.some(([outer, ...holes]) => ring(outer) && !holes.some(ring));
}

/* A point well inside a MultiPolygon, for its label: the middle of the widest stretch across its half height. */
export function middle(polygons) {
  let best = [0, 0], widest = -1;
  for (const rings of polygons) {
    const ys = rings[0].map(c => c[1]), y = (Math.min(...ys) + Math.max(...ys)) / 2, cuts = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y)) cuts.push(xi + (xj - xi) * (y - yi) / (yj - yi));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > widest) { widest = cuts[i + 1] - cuts[i]; best = [(cuts[i] + cuts[i + 1]) / 2, y]; }
  }
  return best;
}

/* 10 is a place with nothing wrong. Each kind of problem counts once however many
   people report it, plus one point if anything has waited over 30 days. */
export function score(open, now) {
  const kinds = new Set(open.flatMap(r => r.issues.length ? r.issues : ["Other"]));
  let n = 10; kinds.forEach(k => { n -= WEIGHT[k]; });
  if (open.some(r => now - r.at > 30 * 86400)) n--;
  n = Math.max(0, n);
  return { n, label: label(n) };
}
const label = n => n >= 8 ? "Good" : n >= 5 ? "Fair" : "Bad";

/* Did this contact reach the right person? One vote each; the majority decides, and a tie or no
   votes means unverified. `key` is the phone's digits. */
export function verified(store, key, skip) {
  const v = [...store.values()].filter(r => r.type === "contact" && r.contact === key && !skip(r)), yes = v.filter(r => r.ok).length;
  return { yes, no: v.length - yes, ok: yes > v.length - yes };
}
/* ---------- wrong contacts ---------- */
export const WRONG = ["The number does not work", "It is someone else's number", "This person was transferred"];
/* The text of a report after opening it, checked. Null if it breaks a rule. */
export function wrongReport(text) {
  try {
    const c = JSON.parse(text);
    if (!isContact(c.contact) || !WRONG.includes(c.reason)) return null;
    return { contact: c.contact, reason: c.reason, ward: clean(c.ward, 60), name: clean(c.name, 80), phone: clean(c.phone, 20), email: clean(c.email, 120), found: clean(c.found, 200) };
  } catch (e) { return null; }
}
/* The official with our checked corrections applied. `file` is corrections.json: the listed number's digits -> what changed. */
export function corrected(person, file) {
  const key = person.phone.slice(1), c = Object.hasOwn(file, key) ? file[key] : null, out = { ...person, key, checked: "", source: "" };
  if (!c) return out;
  if (/^\+\d{10,15}$/.test(c.phone)) out.phone = c.phone;
  if (typeof c.name === "string" && c.name.trim()) out.name = clean(c.name, 80);
  if (typeof c.email === "string") out.email = /^[a-z0-9._+-]{1,64}@[a-z0-9.-]{1,64}\.[a-z]{2,20}$/i.test(c.email) ? c.email : "";
  if (/^\d{4}-\d\d-\d\d$/.test(c.checked)) out.checked = c.checked;
  if (/^https:\/\/[^\s"<>]+$/.test(c.source)) out.source = c.source;
  return out;
}

export function message(o) {
  const where = [o.title, o.ward && "Ward " + o.ward, o.city].filter(Boolean).join(", ");
  return ["Namaskara,", "",
    o.mine ? `I am the citizen caretaker of ${where}.` : `I am writing about ${where}.`,
    o.issues.length ? "Problem: " + o.issues.join(", ") + "." : "",
    o.text, o.photo ? "Photo: " + o.photo : "", `Location: https://www.google.com/maps?q=${o.lat.toFixed(5)},${o.lon.toFixed(5)}`, "",
    "Please let me know when this can be attended to. Thank you."].filter((l, i, a) => l || (i && a[i - 1])).join("\n");
}
