"use strict";
/* Pure logic: no DOM, no network. Covered by tests/test.html. */
const Core = (() => {
  const APP = "streetkeeper";
  const KIND = 30078;            // NIP-78 application data
  const MAX = 500;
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
  const PLACE = /^(way|node|relation)\/\d{1,14}$/;

  /* Relay data is untrusted: return a checked record or null. */
  function parse(ev, now, ns) {
    try {
      if (ev.kind !== KIND || ev.content.length > 4000) return null;
      if (!ev.tags.some(t => t[0] === "t" && t[1] === ns)) return null;
      const d = (ev.tags.find(t => t[0] === "d") || [])[1] || "", c = JSON.parse(ev.content);
      if (!PLACE.test(c.place) || !["own", "release", "update"].includes(c.type)) return null;
      // One slot per person per place, so a later release replaces the claim.
      if (c.type !== "update" && d !== ns + ":own:" + c.place) return null;
      if (ev.created_at > now + 600 || ev.created_at < LAUNCH) return null;
      const lat = Number(c.lat), lon = Number(c.lon);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
      return { id: ev.id, by: ev.pubkey, at: ev.created_at, d, type: c.type, place: c.place, lat, lon,
        title: clean(c.title, 120), name: clean(c.name, 30) || autoName(ev.pubkey), text: clean(c.text, MAX) };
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

  function message(o) {
    const where = [o.title, o.ward && "Ward " + o.ward, o.city].filter(Boolean).join(", ");
    return ["Namaskara,", "",
      o.mine ? `I am the citizen caretaker of ${where}.` : `I am writing about ${where}.`,
      o.issues.length ? "Problem: " + o.issues.join(", ") + "." : "",
      o.text, `Location: https://www.google.com/maps?q=${o.lat.toFixed(5)},${o.lon.toFixed(5)}`, "",
      "Please let me know when this can be attended to. Thank you."].filter((l, i, a) => l || (i && a[i - 1])).join("\n");
  }

  return { APP, KIND, MAX, geohash, cells, autoName, clean, parse, add, owners, message };
})();
