"use strict";
/* Pure logic: no DOM, no network. Covered by tests/test.html. */
const Core = (() => {
  const APP = "streetkeeper";
  const KIND = 30078;            // NIP-78 application data
  const MAX = 500;
  // Photos may only come from these hosts, so a post cannot point phones at a tracker.
  const HOSTS = ["blossom.primal.net", "nostr.download", "nostr.media", "cdn.nostrcheck.me", "files.sovbit.host"];
  // How much each open problem takes off a score of 10.
  const WEIGHT = { "Pothole": 3, "Open drain": 3, "Sewage": 3, "Waterlogging": 2, "Broken footpath": 2, "Streetlight": 2, "Lighting": 2, "Garbage": 2,
    "Fallen tree": 2, "Encroachment": 2, "Broken fence": 1, "No shelter": 2, "Broken seat": 1, "No signboard": 1, "Broken equipment": 2, "Plants dying": 1, "Locked gate": 2, "Toilet": 2, "Other": 1 };
  const LAUNCH = 1797984000;     // no claim can be older than the app itself

  const GH = "0123456789bcdefghjkmnpqrstuvwxyz";
  function geohash(lat, lon, len) {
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
  function cells(w, s, e, n) {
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
  function autoName(pk) {
    const n = parseInt(pk.slice(0, 8), 16);
    return A[n & 15] + B[(n >> 4) & 15] + String((n >>> 8) % 1000).padStart(3, "0");
  }

  const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, n);
  const HEX = /^[0-9a-f]{64}$/;
  const PLACE = /^(way|node|relation)\/\d{1,14}$/;

  function body(c) {
    let text = clean(c.text, MAX), issues = Array.isArray(c.issues) ? [...new Set(c.issues)].filter(i => Object.hasOwn(WEIGHT, i)).slice(0, 8) : null;
    if (!issues) {                 // posts from 0.1 look like "Pothole, Garbage: details"
      const [head, ...rest] = text.split(": "), got = head.split(", ");
      issues = got.every(i => Object.hasOwn(WEIGHT, i)) ? got : [];
      if (issues.length) text = rest.join(": ");
    }
    const g = c.img, at = g && Array.isArray(g.at) ? g.at.filter(h => HOSTS.includes(h)).slice(0, 3) : [];
    return { text, issues, img: at.length && /^[0-9a-f]{64}$/.test(g.sha) ? { sha: g.sha, at } : null };
  }
  const photoURL = (img, i = 0) => `https://${img.at[i]}/${img.sha}.jpg`;

  /* Relay data is untrusted: return a checked record or null. */
  function parse(ev, now, ns) {
    try {
      if (ev.kind !== KIND || ev.content.length > 4000) return null;
      if (!ev.tags.some(t => t[0] === "t" && t[1] === ns)) return null;
      const d = (ev.tags.find(t => t[0] === "d") || [])[1] || "", c = JSON.parse(ev.content);
      if (ev.created_at > now + 600 || ev.created_at < LAUNCH) return null;
      if (c.type === "msg") {        // private: only the two people can read the box
        if (!HEX.test(c.to) || c.to === ev.pubkey || typeof c.box !== "string" || !d.startsWith(`${ns}:msg:${c.to}:`)) return null;
        return { id: ev.id, by: ev.pubkey, at: ev.created_at, d, type: "msg", to: c.to, box: c.box };
      }
      if (!PLACE.test(c.place) || !["own", "release", "update", "gone", "fixed", "ticket", "report", "contact"].includes(c.type)) return null;
      // One slot per person per place, so a later release replaces the claim.
      if ((c.type === "own" || c.type === "release") && d !== ns + ":own:" + c.place) return null;
      if ((c.type === "update" || c.type === "gone") && !d.startsWith(ns + ":upd:" + c.place + ":")) return null;
      const ref = HEX.test(c.ref) ? c.ref : "";
      if (["fixed", "ticket", "report"].includes(c.type) && (!ref || d !== `${ns}:${c.type}:${ref}`)) return null;
      if (c.type === "contact" && (!/^\d{10,12}$/.test(c.contact) || typeof c.ok !== "boolean" || d !== `${ns}:contact:${c.contact}`)) return null;
      const lat = Number(c.lat), lon = Number(c.lon);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
      return { id: ev.id, by: ev.pubkey, at: ev.created_at, d, type: c.type, place: c.place, lat, lon,
        title: clean(c.title, 120), name: clean(c.name, 30) || autoName(ev.pubkey), ...body(c), ref, ...(c.type === "contact" ? { contact: c.contact, ok: c.ok } : {}), ...(c.type === "ticket" ? { no: clean(c.no, 30) } : {}) };
    } catch (e) { return null; }
  }

  /* Keep only the newest record in each (author, slot). True if state changed. */
  function add(store, r) {
    const k = r.by + "|" + r.d, old = store.get(k);
    if (old && (old.at > r.at || (old.at === r.at && old.id <= r.id))) return false;
    store.set(k, r);
    return true;
  }

  /* First active claim wins; ties break on event id so all devices agree. */
  function owners(store) {
    const m = new Map();
    for (const r of store.values()) {
      if (r.type !== "own") continue;
      const o = m.get(r.place);
      if (!o || r.at < o.at || (r.at === o.at && r.id < o.id)) m.set(r.place, r);
    }
    return m;
  }

  /* What is inside a decrypted message. It is as untrusted as any other record. */
  function letter(text) {
    try {
      const c = JSON.parse(text), lat = Number(c.lat), lon = Number(c.lon), t = clean(c.text, MAX);
      if (!t || !PLACE.test(c.place) || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
      return { place: c.place, lat, lon, title: clean(c.title, 120), name: clean(c.name, 30), text: t };
    } catch (e) { return null; }
  }

  /* Reports for a place, newest first, each with its ticket and fix if there is one.
     Only its author, or someone who owned the place at that time, can add those. */
  function issues(store, same, hidden) {
    const all = [...store.values()].filter(r => same(r.place));
    const may = f => p => p.by === f.by || all.some(r => r.by === f.by && ((r.type === "own" && r.at <= f.at) || (r.type === "release" && r.at >= f.at)));
    const mark = (type, r) => all.filter(f => f.type === type && f.ref === r.id && may(f)(r)).sort((a, b) => b.at - a.at)[0] || null;
    return all.filter(r => r.type === "update" && !hidden(r)).map(r => ({ ...r, ticket: mark("ticket", r), fix: mark("fixed", r) })).sort((a, b) => b.at - a.at);
  }
  const openIssues = (store, same, hidden) => issues(store, same, hidden).filter(r => !r.fix);
  /* 10 is a place with nothing wrong. Each kind of problem counts once however many
     people report it, plus one point if anything has waited over 30 days. */
  function score(open, now) {
    const kinds = new Set(open.flatMap(r => r.issues.length ? r.issues : ["Other"]));
    let n = 10; kinds.forEach(k => { n -= WEIGHT[k]; });
    if (open.some(r => now - r.at > 30 * 86400)) n--;
    n = Math.max(0, n);
    return { n, label: n >= 8 ? "Good" : n >= 5 ? "Fair" : "Bad" };
  }

  /* Did this phone number reach the right person? One vote each; the majority decides,
     and a tie or no votes means unverified. */
  function verified(store, digits, skip) {
    const v = [...store.values()].filter(r => r.type === "contact" && r.contact === digits && !skip(r)), yes = v.filter(r => r.ok).length;
    return { yes, no: v.length - yes, ok: yes > v.length - yes };
  }

  function message(o) {
    const where = [o.title, o.ward && "Ward " + o.ward, o.city].filter(Boolean).join(", ");
    return ["Namaskara,", "",
      o.mine ? `I am the citizen caretaker of ${where}.` : `I am writing about ${where}.`,
      o.issues.length ? "Problem: " + o.issues.join(", ") + "." : "",
      o.text, o.photo ? "Photo: " + o.photo : "", `Location: https://www.google.com/maps?q=${o.lat.toFixed(5)},${o.lon.toFixed(5)}`, "",
      "Please let me know when this can be attended to. Thank you."].filter((l, i, a) => l || (i && a[i - 1])).join("\n");
  }

  return { APP, KIND, MAX, HOSTS, WEIGHT, photoURL, letter, issues, openIssues, score, verified, geohash, cells, autoName, clean, parse, add, owners, message };
})();
