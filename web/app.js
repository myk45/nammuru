"use strict";
(() => {
  const N = window.NostrTools, $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  // ?ns=... gives tests their own space so they never touch real claims.
  const NS = /^[a-z0-9-]{1,30}$/.test(params.get("ns") || "") ? Core.APP + "-" + params.get("ns") : Core.APP;
  const WEB = "https://myk45.github.io/streetkeeper/";
  const REPO = "https://github.com/myk45/streetkeeper";
  const RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://nostr.mom"];
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

  /* ---------- helpers ---------- */
  // All text goes through textContent, so relay and OSM data can never become markup.
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === "on") for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
      else if (k === "class") n.className = v;
      else if (v === true) n.setAttribute(k, "");
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  }
  const btn = (label, cls, click) => el("button", { type: "button", class: "btn " + cls, on: { click } }, label);
  let toastT;
  function toast(msg, bad) {
    const t = $("toast");
    t.textContent = msg; t.className = bad ? "bad" : ""; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4500);
  }
  function ago(t) {
    const s = Math.max(0, Date.now() / 1000 - t);
    if (s < 90) return "just now";
    if (s < 5400) return Math.round(s / 60) + " min ago";
    if (s < 129600) return Math.round(s / 3600) + " h ago";
    return new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); };
  /* Our own question box: the browser's says "The page at https://... says", which reads like an error.
     Resolves to the chosen button's value, or null. With `field`, resolves to the typed text. */
  function ask(title, text, buttons, field) {
    return new Promise(done => {
      const input = field && el("input", { class: "field", "aria-label": title, autocomplete: "off", ...field });
      if (input && field.value) input.value = field.value;
      if (input && !field.readonly && !field["data-optional"]) input.required = true;
      const form = el("form", {}, el("h2", {}, title), text && el("p", {}, text), input,
        el("div", { class: "row" }, buttons.map(([label, value, cls]) => {
          const b = btn(label, cls || "", () => { if (b.type === "submit") return; answer = value; box.close(); });
          if (input && value) b.type = "submit";      // so the Enter key works too
          return b;
        })));
      const box = el("dialog", { "aria-label": title }, form);
      let answer = null;
      form.addEventListener("submit", e => { e.preventDefault(); answer = input.value; box.close(); });
      box.addEventListener("click", e => { if (e.target === box) box.close(); });
      box.addEventListener("close", () => { calm = Date.now() + 300; box.remove(); done(answer); });
      document.body.append(box); box.showModal(); calm = Date.now() + 300;
    });
  }
  // The second tap of a double tap must not hit whatever a box has just covered or uncovered.
  let calm = 0;
  document.addEventListener("click", e => { if (e.detail > 0 && Date.now() < calm) { e.stopPropagation(); e.preventDefault(); } }, true);
  const sure = (title, text, yes) => ask(title, text, [[yes, true, "main"], ["Cancel", null]]);
  async function copy(text, done) {
    if (window.SkAndroid && window.SkAndroid.copy) { window.SkAndroid.copy(text); return toast(done); }
    try { await navigator.clipboard.writeText(text); toast(done); }
    catch (e) { ask("Copy this", "Select the text and copy it.", [["Close", null, "main"]], { readonly: true, value: text }); }
  }

  /* ---------- identity: a key pair made on this device, no signup ---------- */
  const unhex = h => Uint8Array.from(h.match(/../g), b => parseInt(b, 16));
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  let sk;
  const saved = localStorage.getItem("sk.key");
  if (/^[0-9a-f]{64}$/.test(saved || "")) sk = unhex(saved);
  else { sk = N.generateSecretKey(); localStorage.setItem("sk.key", hex(sk)); localStorage.setItem("sk.new", "1"); }
  let me = N.getPublicKey(sk);
  // On a new device the name comes back from this person's own latest record.
  const myName = () => {
    const n = localStorage.getItem("sk.name");
    if (n !== null) return n || Core.autoName(me);
    const last = [...store.values()].filter(r => r.by === me && r.name).sort((a, b) => b.at - a.at)[0];
    return last ? last.name : Core.autoName(me);
  };
  /* Incognito windows and cleared browsers forget the key, and a website cannot tell that it is the
     same device. So the key can travel in a private link, and a new browser asks before starting over. */
  const myLink = () => (window.SkAndroid ? WEB : location.origin + location.pathname + location.search) + "#me=" + N.nip19.nsecEncode(sk);
  function readKey(s) {
    try { const d = N.nip19.decode((String(s).match(/nsec1[a-z0-9]+/) || [""])[0]); return d.type === "nsec" ? d.data : null; } catch (e) { return null; }
  }
  async function become(key) {
    sk = key; me = N.getPublicKey(sk);
    localStorage.setItem("sk.key", hex(sk));
    for (const k of ["sk.name", "sk.new", "sk.save"]) localStorage.removeItem(k);
    // Fetch this person's records first, so the next action carries the right name.
    await Promise.race([pool.querySync(RELAYS, { kinds: [Core.KIND], "#t": [NS], authors: [me], limit: 1000 }, { maxWait: 4000 }).then(l => l.forEach(take)), new Promise(ok => setTimeout(ok, 5000))]).catch(() => {});
    listenMine(); changed();
    toast(`Welcome back, ${myName()}.`);
  }
  async function enterKey() {
    const v = await ask("Use my account", "Paste your private link or key. It replaces the account on this device.", [["Continue", true, "main"], ["Cancel", null]], { placeholder: "Private link or nsec1…" });
    if (v === null) return false;
    const k = readKey(v);
    if (!k) { toast("That is not a valid link or key.", true); return false; }
    await become(k); return true;
  }
  async function known() {
    if (!localStorage.getItem("sk.new")) return true;
    const a = await ask("Have you used Streetkeeper before?", "This device does not know you yet. That is normal in incognito, or after clearing data.", [["I'm new here", "new", "main"], ["Use my account", "old"], ["Cancel", null]]);
    if (a === "old") return enterKey();
    if (a !== "new") return false;
    localStorage.removeItem("sk.new"); localStorage.setItem("sk.save", "1");
    return true;
  }
  const copyLink = () => copy(myLink(), "Private link copied. Keep it to yourself.");
  async function gated(f) {
    if (!await known()) return;
    await f();
    if (window.SkAndroid || !localStorage.getItem("sk.save") || ![...store.values()].some(r => r.by === me)) return;
    localStorage.removeItem("sk.save");
    if (await ask("Save your private link", "It brings you back to this account in incognito or on another phone. Bookmark it or keep it in your notes. Anyone who has it can act as you.", [["Copy my link", true, "main"], ["Not now", null]])) await copyLink();
  }
  async function linkIn() {
    if (!location.hash.startsWith("#me=")) return;
    const k = readKey(location.hash);
    history.replaceState(null, "", location.pathname + location.search);   // keep the secret off the screen
    if (!k) return toast("That private link is not complete.", true);
    if (N.getPublicKey(k) === me) return toast(`Welcome back, ${myName()}.`);
    if (await ask("Continue with your account?", `This link holds an account. It replaces ${myName()} on this device. Only continue if the link is yours.`, [["Continue", true, "main"], ["Cancel", null]])) await become(k);
  }
  addEventListener("hashchange", linkIn);

  /* ---------- shared claims over public relays ---------- */
  let pool = new N.SimplePool();
  const store = new Map();
  let owned = new Map(), subbed = new Set(), pending = null;
  function changed() {
    if (pending) return;
    pending = setTimeout(() => { pending = null; owned = Core.owners(new Map([...store].filter(([, r]) => !blocked.people.has(r.by)))); paint(); unread(); if (sel) renderSoft(); else if (view) view(); }, 80);
  }
  function take(ev) {
    const r = Core.parse(ev, Date.now() / 1000, NS);
    if (r && Core.add(store, r)) changed();
  }
  function listen() {
    const b = map.getBounds(), seen = map.getZoom() < 8 ? [] : Core.cells(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
    // My own places are always followed, so their issues show in My places.
    const own = [...owned.values()].filter(r => r.by === me).map(r => Core.geohash(r.lat, r.lon, 4));
    const need = [...new Set([...(seen.length > 60 ? [] : seen), ...own])].filter(c => !subbed.has(c)).slice(0, 100);
    if (!need.length) return;
    need.forEach(c => subbed.add(c));
    pool.subscribeMany(RELAYS, [{ kinds: [Core.KIND], "#t": [NS], "#g": need, limit: 2000 }], { onevent: take });
  }
  /* A phone that slept can hold sockets that look open but are dead, and the
     library would keep using them. So start over with fresh ones. */
  let born = Date.now(), wait = 3000;
  function reconnect() {
    const old = pool;                  // closed later: another save may still be using it
    setTimeout(() => { try { old.close(RELAYS); } catch (e) { /* already gone */ } }, 15000);
    pool = new N.SimplePool(); subbed = new Set(); born = Date.now();
    listen(); listenMine(); listenContacts();
  }
  let left = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") left = Date.now();
    else if (left && Date.now() - left > 3000) reconnect();
  });
  // Connections can also drop while the page is open. Retry, more slowly each time it fails.
  setInterval(() => {
    const all = [...pool.listConnectionStatus().values()];
    if (document.visibilityState === "hidden" || !all.length) return;
    if (all.filter(Boolean).length > 1) wait = 3000;
    else if (Date.now() - born > wait) { wait = Math.min(wait * 2, 60000); reconnect(); }
  }, 2000);
  addEventListener("online", reconnect);
  // Votes on contacts belong to a whole city, since one engineer covers many map cells.
  const contactCities = new Set();
  function listenContacts() {
    if (contactCities.size) pool.subscribeMany(RELAYS, [{ kinds: [Core.KIND], "#t": [NS], "#g": [...contactCities].map(c => "contacts-" + c), limit: 5000 }], { onevent: take });
  }
  function listenMine() {
    pool.subscribeMany(RELAYS, [{ kinds: [Core.KIND], "#t": [NS], authors: [me], limit: 1000 }, { kinds: [Core.KIND], "#t": [NS], "#p": [me], limit: 1000 }], { onevent: take });
  }
  /* x: { text, issues, img } for a post, { ref } for fixed/report, { ref, no } for a ticket, { d } to blank out an own post, { contact, ok } for a vote. */
  async function send(type, p, x = {}) {
    const d = x.d || (type === "update" ? `${NS}:upd:${p.id}:${Date.now()}` : x.ref ? `${NS}:${type}:${x.ref}` : x.contact ? `${NS}:contact:${x.contact}` : `${NS}:own:${p.id}`);
    await publish(d, type, x.contact ? "contacts-" + p.city : Core.geohash(p.lat, p.lon, 4), { place: p.id, title: p.title, name: myName(), text: x.text || "",
      issues: x.issues, img: x.img || undefined, ref: x.ref, no: x.no, contact: x.contact, ok: x.ok, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) });
  }
  async function publish(d, type, g, content, to) {
    const now = Math.floor(Date.now() / 1000), prev = store.get(me + "|" + d);
    const at = Math.max(now, prev ? prev.at + 1 : 0);
    const tags = [["d", d], ["t", NS], ["g", g]];
    if (to) tags.push(["p", to]);
    if (NS !== Core.APP) tags.push(["expiration", String(now + 86400)]);
    const ev = N.finalizeEvent({ kind: Core.KIND, created_at: at, tags,
      content: JSON.stringify({ v: 2, type, ...content }) }, sk);
    const put = ms => Promise.any(pool.publish(RELAYS, ev).map(q => Promise.race([q, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))])));
    const tried = pool;
    try { await put(4000); }           // saved once any relay accepts it
    catch (e) { if (pool === tried) reconnect(); await put(9000); }
    take(ev);
  }

  /* ---------- private messages: only the sender and the receiver can read them ---------- */
  const shut = new Set(JSON.parse(localStorage.getItem("sk.blocked") || "[]"));
  const read = JSON.parse(localStorage.getItem("sk.read") || "{}"), opened = new Map();
  let view = null;                   // redraws the open screen when it is not a place
  function letter(r) {
    const peer = r.by === me ? r.to : r.by, k = me + r.id;
    if (!opened.has(k)) {
      let l = null;
      try { l = Core.letter(N.nip44.decrypt(r.box, N.nip44.getConversationKey(sk, peer))); } catch (e) { /* not readable */ }
      opened.set(k, l && { ...l, at: r.at, d: r.d, id: r.id, mine: r.by === me, peer });
    }
    return opened.get(k);
  }
  /* One chat per person per place, latest first. */
  function chats() {
    const m = new Map();
    for (const r of store.values()) {
      if (r.type !== "msg" || (r.by !== me && r.to !== me) || shut.has(r.by) || shut.has(r.to) || blocked.people.has(r.by)) continue;
      const l = letter(r);
      if (!l) continue;
      const k = l.peer + "|" + l.place;
      if (!m.has(k)) m.set(k, { k, peer: l.peer, place: l, list: [] });
      m.get(k).list.push(l);
    }
    for (const c of m.values()) {
      c.list.sort((a, b) => a.at - b.at || (a.d < b.d ? -1 : 1)); c.last = c.list[c.list.length - 1];
      const theirs = c.list.filter(l => !l.mine);
      c.name = theirs.length ? theirs[theirs.length - 1].name : "";
      c.unread = theirs.filter(l => l.at > (read[me + c.k] || 0)).length;
    }
    return [...m.values()].sort((a, b) => b.last.at - a.last.at);
  }
  function unread() {
    const n = chats().reduce((s, c) => s + c.unread, 0);
    $("me").replaceChildren("My places", ...(n ? [el("span", { class: "count", "aria-label": `${n} unread ${n === 1 ? "message" : "messages"}` }, String(n))] : []));
  }
  /* p: { place, title, lat, lon } */
  function chat(peer, p, name) {
    const k = peer + "|" + p.place, list = el("ul", { class: "chat", "aria-label": "Messages" });
    sel = null; ++turn; paint(); $("hint").textContent = "";
    const box = el("textarea", { placeholder: "Write a message", maxlength: Core.MAX, "aria-label": "Message" });
    const go = btn("Send", "main", async () => {
      const text = box.value.trim();
      if (!text) return;
      go.disabled = true;
      try {
        await gated(async () => {
          if (peer === me) return toast("This place is yours.", true);
          const sealed = N.nip44.encrypt(JSON.stringify({ place: p.place, title: p.title, lat: p.lat, lon: p.lon, name: myName(), text }), N.nip44.getConversationKey(sk, peer));
          await publish(`${NS}:msg:${peer}:${Date.now()}`, "msg", "msg", { to: peer, box: sealed }, peer);
          box.value = "";
          if (shut.delete(peer)) localStorage.setItem("sk.blocked", JSON.stringify([...shut]));   // writing to someone unblocks them
          draw();
        });
      } catch (e) { toast("Could not send. Check your connection and try again.", true); }
      go.disabled = false;
    });
    let was = null;
    const draw = () => {
      const c = chats().find(x => x.k === k), l = c ? c.list : [];
      if (c && c.unread) { read[me + k] = Math.max(...l.map(x => x.at)); localStorage.setItem("sk.read", JSON.stringify(read)); unread(); }
      const now = l.map(x => x.id).join();
      if (now !== was) {
        was = now;
        list.replaceChildren(...(l.length ? l.map(x => el("li", { class: x.mine ? "mine" : "" }, x.text, el("span", {}, ago(x.at)))) : [el("li", { class: "none" }, "No messages yet.")]));
        if (l.length) list.scrollTop = list.scrollHeight;
      }
    };
    $("body").replaceChildren(el("h1", {}, name || Core.autoName(peer)), el("div", { class: "links" }, btn(p.title || "Open place", "small quiet", () => goTo(p)),
      btn("Block", "small quiet", async () => {
        if (!await sure("Block this person?", "You will not see their messages on this device again.", "Block")) return;
        shut.add(peer); localStorage.setItem("sk.blocked", JSON.stringify([...shut])); unread(); $("me").click(); toast("Blocked.");
      })), list, box, el("div", { class: "row" }, go), el("p", { class: "sub" }, "Only the two of you can read this. They see it when they next open Streetkeeper."));
    $("sheet").hidden = false; $("sheet").scrollTop = 0; view = draw; draw();
  }

  /* ---------- photos on public Blossom hosts ---------- */
  const auth = (verb, sha) => "Nostr " + btoa(JSON.stringify(N.finalizeEvent({ kind: 24242, created_at: Math.floor(Date.now() / 1000) - 5,
    content: verb + " photo", tags: [["t", verb], ["x", sha], ["expiration", String(Math.floor(Date.now() / 1000) + 600)]] }, sk)));
  /* Redrawing on a canvas shrinks the photo and drops its GPS and camera metadata. */
  async function shrink(file) {
    const u = URL.createObjectURL(file);
    try {
      const i = new Image(); i.src = u; await i.decode();
      const k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("encode")), "image/jpeg", 0.72));
    } finally { URL.revokeObjectURL(u); }
  }
  /* Keep two copies, trying hosts in order until two accept. One is enough to go on. */
  async function upload(blob) {
    const sha = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))), at = [], queue = [...Core.HOSTS];
    const worker = async () => {
      while (queue.length && at.length < 2) {
        const h = queue.shift();
        try {
          const r = await fetch(`https://${h}/upload`, { method: "PUT", body: blob, headers: { Authorization: auth("upload", sha), "Content-Type": "image/jpeg" }, signal: AbortSignal.timeout(20000) });
          // Some hosts recompress; a changed file has another address, so it is no use as a copy.
          if (r.ok && (await r.json()).sha256 === sha) { at.push(h); return; }
        } catch (e) { /* try the next host */ }
      }
    };
    await Promise.all([worker(), worker()]);
    if (!at.length) throw new Error("no host");
    return { sha, at };
  }
  // A photo still used by one of my live reports must stay.
  const used = (img, but) => [...store.values()].some(r => r.by === me && r.type === "update" && r.id !== but && r.img && r.img.sha === img.sha);
  const erase = (img, but) => used(img, but) ? Promise.resolve() : Promise.allSettled(img.at.map(h => fetch(`https://${h}/${img.sha}`, { method: "DELETE", headers: { Authorization: auth("delete", img.sha) } })));

  /* ---------- moderation: hidden on this device, or blocked for everyone ---------- */
  const mute = new Set(JSON.parse(localStorage.getItem("sk.hidden") || "[]"));
  let blocked = { posts: new Set(), people: new Set(), photos: new Set() };
  async function loadBlocks() {
    // Read from the site, so a block also reaches phones that have not updated.
    const b = await getJSON((location.hostname === "streetkeeper.invalid" ? WEB : "") + "blocklist.json");
    blocked = { posts: new Set(b.posts), people: new Set(b.people), photos: new Set(b.photos) };
    changed();
  }
  const hidden = r => mute.has(r.id) || blocked.posts.has(r.id) || blocked.people.has(r.by) || (r.img && blocked.photos.has(r.img.sha));
  function hide(r) { mute.add(r.id); localStorage.setItem("sk.hidden", JSON.stringify([...mute].slice(-500))); }

  /* ---------- map ---------- */
  const start = (() => {
    const m = /^#(way|node|relation)\/(\d+)@(-?[\d.]+),(-?[\d.]+)$/.exec(location.hash);
    if (m) return { place: m[1] + "/" + m[2], center: [+m[4], +m[3]], zoom: 17 };
    try { const v = JSON.parse(localStorage.getItem("sk.view")); if (v && v.zoom > 3) return v; } catch (e) { /* first visit */ }
    return { center: [77.5946, 12.9716], zoom: 14.5 };
  })();
  const map = new maplibregl.Map({ container: "map", style: "https://tiles.openfreemap.org/styles/positron",
    center: start.center, zoom: start.zoom, maxZoom: 19, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
  map.touchZoomRotate.disableRotation();
  window.__sk = { map, store, get sel() { return sel; }, get owned() { return owned; } };

  let cities = [], sel = null;
  const packs = {};                 // city id -> officials
  const tiles = new Map();          // "city/x_y" -> promise
  const places = new Map();         // place id -> place
  const alias = new Map();          // any member way id -> place id
  const MIN = 14;

  function place(o, city) {
    let p = places.get(o.i);
    if (p) return p;
    const lines = o.g.map(a => { const l = []; for (let i = 0; i < a.length; i += 2) l.push([a[i] / 1e5, a[i + 1] / 1e5]); return l; });
    const main = lines.reduce((a, b) => b.length > a.length ? b : a);
    let [lon, lat] = main[main.length >> 1];
    if (o.k !== "road") {
      const xs = main.map(c => c[0]), ys = main.map(c => c[1]);
      lon = (Math.min(...xs) + Math.max(...xs)) / 2; lat = (Math.min(...ys) + Math.max(...ys)) / 2;
    }
    const type = o.k === "road" ? "line" : main.length > 3 ? "area" : "point";
    p = { id: o.i, kind: o.k, name: o.n || "", sub: o.s || "", ward: o.w, city, works: o.wk || [], lines, lat, lon, type,
      title: o.n || (o.k === "road" ? "Unnamed road" : "Unnamed " + o.k) };
    places.set(p.id, p); alias.set(p.id, p.id);
    (o.m || []).forEach(w => alias.set("way/" + w, p.id));
    return p;
  }
  function feature(p) {
    const g = p.type === "line" ? { type: "MultiLineString", coordinates: p.lines }
      : p.type === "area" ? { type: "MultiPolygon", coordinates: p.lines.map(l => [l]) }
      : { type: "Point", coordinates: [p.lon, p.lat] };
    const o = ownerOf(p);
    return { type: "Feature", geometry: g, properties: { id: p.id, own: !o ? 0 : o.by === me ? 2 : 1, kind: p.kind } };
  }
  // The OSM way a claim was made on may since have been merged into a longer road.
  let byPlace = new Map();
  function reindex() {
    byPlace = new Map();
    for (const [id, r] of owned) {
      const k = alias.get(id) || id, o = byPlace.get(k);
      if (!o || r.at < o.at) byPlace.set(k, r);
    }
  }
  const ownerOf = p => byPlace.get(p.id);
  function cellsInView(city) {
    const b = map.getBounds(), c = city.cell, out = [], have = city.set || (city.set = new Set(city.tiles));
    for (let x = Math.floor(b.getWest() / c); x <= Math.floor(b.getEast() / c); x++)
      for (let y = Math.floor(b.getSouth() / c); y <= Math.floor(b.getNorth() / c); y++) if (have.has(x + "_" + y)) out.push(x + "_" + y);
    return out;
  }
  function loadTile(city, k) {
    const key = city.id + "/" + k;
    if (!tiles.has(key)) tiles.set(key, getJSON(`data/${city.id}/t/${k}.json`).then(a => a.map(o => place(o, city.id).id))
      .catch(e => { tiles.delete(key); throw e; }));
    return tiles.get(key);
  }
  function officials(id) {
    return packs[id] || (packs[id] = getJSON(`data/${id}/officials.json`).catch(e => { delete packs[id]; throw e; }));
  }
  let shown = new Set();
  async function refresh() {
    listen();
    if (map.getZoom() < MIN) { shown = new Set(); paint(); return; }
    const jobs = cities.flatMap(c => cellsInView(c).map(k => loadTile(c, k)));
    const res = await Promise.allSettled(jobs);
    if (res.some(r => r.status === "rejected")) toast("Some roads could not load. Check your connection.", true);
    shown = new Set(res.flatMap(r => r.value || []));
    paint();
  }
  function paint() {
    if (!map.getSource("places")) return;
    reindex();
    const f = [...shown].map(id => feature(places.get(id)));
    if (sel && !shown.has(sel.id)) f.push(feature(sel));
    map.getSource("places").setData({ type: "FeatureCollection", features: f });
    map.getSource("dots").setData({ type: "FeatureCollection", features: [...byPlace.values()].map(r => ({ type: "Feature",
      geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { id: r.place, own: r.by === me ? 2 : 1 } })) });
    map.getSource("sel").setData({ type: "FeatureCollection", features: sel ? [feature(sel)] : [] });
    const z = map.getZoom();
    $("hint").textContent = sel ? "" : z < MIN ? "Zoom in to pick a road or park" : inCity() ? "Tap a road, park, lake or bus stop" : "Tap a road or park. No officials listed here yet.";
  }
  const inCity = (lon = map.getCenter().lng, lat = map.getCenter().lat) =>
    cities.find(c => lon >= c.bbox[0] && lon <= c.bbox[2] && lat >= c.bbox[1] && lat <= c.bbox[3]);

  map.on("load", async () => {
    const empty = { type: "FeatureCollection", features: [] };
    for (const s of ["places", "dots", "sel"]) map.addSource(s, { type: "geojson", data: empty });
    const col = ["match", ["get", "own"], 2, "#ffc914", 1, "#0b7a4b", "#7d8aa3"];
    const w = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 14, a, 16, b, 19, c];
    const line = ["==", ["geometry-type"], "LineString"], poly = ["==", ["geometry-type"], "Polygon"], pt = ["==", ["geometry-type"], "Point"];
    const pick0 = ["match", ["get", "own"], 0, "#f57c00", "#2f6fed"];   // orange: nobody owns it yet
    const round = { "line-cap": "round", "line-join": "round" };
    map.addLayer({ id: "area", type: "fill", source: "places", filter: poly, paint: { "fill-color": ["match", ["get", "own"], 2, "#ffc914", 1, "#0b7a4b", ["match", ["get", "kind"], "lake", "#6fb1d6", "#8cc59a"]], "fill-opacity": 0.4 } });
    map.addLayer({ id: "road", type: "line", source: "places", filter: ["all", line, ["==", ["get", "own"], 0]], layout: round, paint: { "line-color": "#7d8aa3", "line-opacity": 0.5, "line-width": w(1.2, 3, 8) } });
    map.addLayer({ id: "road-case", type: "line", source: "places", filter: ["all", line, [">", ["get", "own"], 0]], layout: round, paint: { "line-color": ["match", ["get", "own"], 2, "#14213d", "#0b7a4b"], "line-width": w(4, 7, 13) } });
    map.addLayer({ id: "road-mine", type: "line", source: "places", filter: ["all", line, ["==", ["get", "own"], 2]], paint: { "line-color": "#ffc914", "line-width": w(3, 5, 10), "line-dasharray": [2, 2] } });
    map.addLayer({ id: "sel-case", type: "line", source: "sel", filter: ["any", line, poly], layout: round, paint: { "line-color": pick0, "line-opacity": ["match", ["get", "own"], 0, 0.95, 0.45], "line-width": ["interpolate", ["linear"], ["zoom"], 14, ["match", ["get", "own"], 0, 5, 10], 16, ["match", ["get", "own"], 0, 8, 15], 19, ["match", ["get", "own"], 0, 15, 24]] } });
    map.addLayer({ id: "sel-area", type: "fill", source: "sel", filter: ["all", poly, ["==", ["get", "own"], 0]], paint: { "fill-color": "#f57c00", "fill-opacity": 0.45 } }, "sel-case");
    map.addLayer({ id: "point", type: "circle", source: "places", minzoom: 15, filter: pt, paint: { "circle-radius": w(3, 5, 9), "circle-color": col, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
    map.addLayer({ id: "sel-pt", type: "circle", source: "sel", filter: pt, paint: { "circle-radius": 13, "circle-color": pick0, "circle-opacity": ["match", ["get", "own"], 0, 0.9, 0.4] } });
    map.addLayer({ id: "dots", type: "circle", source: "dots", maxzoom: MIN, paint: { "circle-radius": 6, "circle-color": col, "circle-stroke-color": "#14213d", "circle-stroke-width": 1.5 } });
    try { cities = await getJSON("data/cities.json"); } catch (e) { toast("Could not load city data. Check your connection.", true); }
    map.on("moveend", () => {
      const c = map.getCenter();
      localStorage.setItem("sk.view", JSON.stringify({ center: [c.lng, c.lat], zoom: map.getZoom() }));
      refresh();
    });
    listenMine();
    loadBlocks().catch(() => {});
    await refresh();
    if (start.place) {
      const p = places.get(alias.get(start.place)) || await fromOSM({ lng: start.center[0], lat: start.center[1] }, start.place);
      if (p) select(p); else toast("That place could not be found.", true);
    }
    document.body.dataset.ready = "1";
  });

  /* ---------- picking ---------- */
  const px = c => map.project(c);
  function distLine(p, q) {
    let best = 1e9;
    for (const l of p.lines) for (let i = 0; i < l.length; i++) {
      const a = px(l[i]), b = px(l[Math.min(i + 1, l.length - 1)]), dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
    }
    return best;
  }
  function pick(q) {
    const R = 16, ids = new Set(map.queryRenderedFeatures([[q.x - R, q.y - R], [q.x + R, q.y + R]], { layers: ["area", "road", "road-case", "point"] }).map(f => f.properties.id));
    const near = [...ids].map(id => places.get(id)).filter(Boolean).map(p => ({ p, d: distLine(p, q) }));
    const best = t => near.filter(n => n.p.type === t && n.d <= R).sort((a, b) => a.d - b.d)[0];
    const pt = best("point"), ln = best("line");
    if (pt && (!ln || pt.d <= 12)) return pt.p;
    if (ln) return ln.p;
    const under = new Set(map.queryRenderedFeatures([q.x, q.y], { layers: ["area"] }).map(f => f.properties.id));
    // Smallest area wins: a playground inside a park stays tappable.
    const size = p => { const l = p.lines[0], x = l.map(c => c[0]), y = l.map(c => c[1]); return (Math.max(...x) - Math.min(...x)) * (Math.max(...y) - Math.min(...y)); };
    return near.filter(n => under.has(n.p.id)).map(n => n.p).sort((a, b) => size(a) - size(b))[0];
  }
  map.on("click", async e => {
    $("results").hidden = true;
    if (map.getZoom() < MIN) {
      const d = map.queryRenderedFeatures([[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]], { layers: ["dots"] })[0];
      map.easeTo({ center: d ? d.geometry.coordinates : e.lngLat, zoom: 16 });
      return;
    }
    let p = pick(e.point);
    if (!p && !shown.size) {        // no city pack here: ask OpenStreetMap directly
      $("hint").textContent = "Looking up OpenStreetMap…";
      try { p = await fromOSM(e.lngLat); } catch (err) { toast("OpenStreetMap lookup failed. Try again in a moment.", true); }
    }
    if (p) select(p); else { close(); paint(); }
  });

  /* Anywhere outside a city pack: one live Overpass lookup per tap. */
  async function fromOSM(at, id) {
    const a = `(around:25,${at.lat},${at.lng})`;
    const q = id ? `[out:json][timeout:20];${id.split("/")[0]}(${id.split("/")[1]});out geom;`
      : `[out:json][timeout:20];(way${a}[highway][highway!~"^(service|footway|path|cycleway|track|steps|corridor|construction|proposed)$"];way${a}[leisure~"^(park|playground)$"];way${a}[natural=water][name];node${a}[highway=bus_stop];);out geom;is_in(${at.lat},${at.lng})->.a;way(pivot.a)[leisure~"^(park|playground)$"];out geom;`;
    let d, err;
    for (const u of OVERPASS) {
      try { const r = await fetch(u, { method: "POST", body: new URLSearchParams({ data: q }) }); if (!r.ok) throw new Error(r.status); d = await r.json(); break; } catch (e) { err = e; }
    }
    if (!d) throw err;
    const found = d.elements.filter(e => e.tags && (e.geometry || e.type === "node")).map(e => {
      const t = e.tags, g = (e.geometry || [e]).flatMap(c => [Math.round(c.lon * 1e5), Math.round(c.lat * 1e5)]);
      const k = t.leisure || (t.natural === "water" ? "lake" : t.highway === "bus_stop" ? "bus stop" : "road");
      return place({ i: e.type + "/" + e.id, k, n: t["name:en"] || t.name, s: k === "road" ? t.highway : "", w: -1, g: [g] }, null);
    });
    const q0 = px(at);
    return found.sort((x, y) => distLine(x, q0) - distLine(y, q0))[0];
  }

  /* ---------- place sheet ---------- */
  const ISSUES = { road: ["Pothole", "Garbage", "Streetlight", "Broken footpath", "Waterlogging", "Open drain", "Fallen tree"],
    lake: ["Garbage", "Sewage", "Encroachment", "Broken fence", "Lighting"],
    "bus stop": ["No shelter", "Broken seat", "Garbage", "Lighting", "No signboard"],
    other: ["Garbage", "Lighting", "Broken equipment", "Plants dying", "Locked gate", "Toilet"] };
  const fresh = () => ({ issues: new Set(), text: "", photo: null });
  let draft = fresh(), stale = false;

  function select(p) {
    sel = p; view = null; draft = fresh();
    history.replaceState(null, "", location.search + `#${p.id}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`);
    paint(); render(); $("sheet").scrollTop = 0;
    // On phones the sheet covers the lower map, so lift the place into the visible strip.
    const h = innerHeight;
    if (innerWidth < 760 && px([p.lon, p.lat]).y > h * 0.27) map.easeTo({ center: [p.lon, p.lat], offset: [0, -h * 0.31], duration: 350 });
  }
  function close() {
    const box = document.querySelector("dialog[open]");
    if (box) { box.close(); return true; }
    if ($("sheet").hidden) return false;
    $("sheet").hidden = true; sel = null; view = null;
    history.replaceState(null, "", location.pathname + location.search);
    paint();
    return true;
  }
  $("close").onclick = close;
  window.skBack = close;              // Android back button
  // New relay data must not wipe what someone is typing.
  function renderSoft() {
    const a = document.activeElement;
    if (a && $("sheet").contains(a) && /TEXTAREA|INPUT/.test(a.tagName)) { stale = true; return; }
    const y = $("sheet").scrollTop; render().then(() => { $("sheet").scrollTop = y; });
  }
  $("body").addEventListener("focusout", () => setTimeout(() => { if (stale && sel) { stale = false; renderSoft(); } }, 200));

  const ICON = {
    Call: "M6.600 10.800a15 15 0 0 0 6.600 6.600l2.200-2.200a1 1 0 0 1 1-.25 11.400 11.400 0 0 0 3.600.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.500a1 1 0 0 1 1 1c0 1.250.2 2.450.57 3.570a1 1 0 0 1-.25 1z",
    WhatsApp: "M12 2a10 10 0 0 0-8.600 15L2 22l5.100-1.300A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.200-1.200l-.3-.2-3 .8.8-2.900-.2-.3A8 8 0 1 1 12 20zm4.500-6c-.25-.12-1.450-.7-1.700-.8-.2-.1-.4-.12-.55.12l-.75.950c-.15.15-.3.180-.5.060a6.600 6.600 0 0 1-3.300-2.900c-.25-.4.25-.4.700-1.300.1-.15.050-.3 0-.4l-.750-1.800c-.2-.5-.4-.4-.55-.4h-.5a.9.900 0 0 0-.65.300A2.700 2.700 0 0 0 7 9.900c0 1.600 1.200 3.100 1.350 3.300s2.300 3.500 5.600 4.900c2.100.8 2.900.9 3.900.7.600-.1 1.450-.6 1.650-1.200s.2-1.050.150-1.150-.3-.2-.55-.3z",
    SMS: "M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 1-2zm3 6v2h2V9zm4 0v2h2V9zm4 0v2h2V9z",
    Email: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 8 8-5.500V7l-8 5-8-5v.5z",
    Check: "M9.500 16.200 5.300 12l-1.500 1.500 5.700 5.700L20.700 8l-1.500-1.500z",
    Camera: "M9 4 7.500 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.500L15 4zm3 4.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9z" };
  function icon(n) {
    const S = "http://www.w3.org/2000/svg", v = document.createElementNS(S, "svg"), p = document.createElementNS(S, "path");
    v.setAttribute("viewBox", "0 0 24 24"); v.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICON[n]); p.setAttribute("fill", "currentColor");
    v.append(p); return v;
  }
  const base64 = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(b); });

  let turn = 0;
  async function render() {
    const p = sel, my = ++turn;
    if (!p) return;
    let off = null, failed = false;
    if (p.city) try { off = await officials(p.city); } catch (e) { failed = true; }
    if (off && !contactCities.has(p.city)) { contactCities.add(p.city); listenContacts(); }
    if (my !== turn || sel !== p) return;
    const w = off && off.wards[p.ward], o = ownerOf(p), mine = !!o && o.by === me;
    const act = (b, f) => { b.onclick = async () => {
      b.disabled = true;
      try { await gated(f); } catch (e) { toast("Could not save. Check your connection and try again.", true); }
      b.disabled = d.posted && b === post;
    }; return b; };

    const all = Core.issues(store, id => (alias.get(id) || id) === p.id, hidden), open = all.filter(r => !r.fix), done = all.filter(r => r.fix).sort((a, b) => b.fix.at - a.fix.at);
    const raised = open.filter(r => r.ticket).length;
    const own = el("div", { class: "owner" + (o ? " taken" : "") });
    if (!o) {
      own.append(el("strong", {}, "No owner yet"), act(btn(`Own this ${p.kind}`, "main"), async () => { await send("own", p); toast(`${p.title} is yours to look after.`); }));
    } else {
      const s = Core.score(open, Date.now() / 1000);
      own.append(el("div", {}, el("strong", {}, mine ? "You own this" : `Owned by ${o.name}`), el("p", { class: "sub" }, "Since " + ago(o.at)),
          mine && act(btn("Give up ownership", "quiet"), async () => { if (await sure(`Give up ${p.title}?`, "Someone else can then take it.", "Give it up")) { await send("release", p); toast("Released."); } }),
          !mine && btn("Message owner", "small", () => chat(o.by, { place: o.place, title: p.title, lat: p.lat, lon: p.lon }, o.name))),
        el("div", { class: "score " + s.label.toLowerCase(), role: "img", "aria-label": `Condition ${s.n} out of 10, ${s.label}` }, el("b", {}, String(s.n)), el("span", {}, "/10"), el("em", {}, s.label)));
    }

    const issue = r => {
      const author = r.by === me, row = el("div", { class: "links" });
      if (author || mine) row.append(act(btn("Mark as resolved", "small"), async () => { await send("fixed", p, { ref: r.id }); toast("Marked as resolved."); }),
        act(btn(r.ticket ? "Edit ticket" : "Ticket raised?", "small"), async () => {
          const no = await ask("Ticket raised", "Add this once a complaint is filed with the city. The number is optional and public.", [["Save", true, "main"], ["Cancel", null]],
            { placeholder: "Ticket number", maxlength: 30, "data-optional": true, value: r.ticket ? r.ticket.no : "" });
          if (no === null) return;
          await send("ticket", p, { ref: r.id, no: no.trim() }); toast("Status updated.");
        }));
      if (author) row.append(act(btn("Delete", "small quiet"), async () => {
        if (!await sure("Delete this report?", r.img ? "Its photo is deleted too." : "", "Delete report")) return;
        await send("gone", p, { d: r.d }); if (r.img) await erase(r.img, r.id); toast("Deleted.");
      }));
      else row.append(btn("Hide", "small quiet", () => { hide(r); render(); }), act(btn("Flag", "small quiet"), async () => {
        if (!await sure("Flag this report?", "Use this for abuse or private details. It is hidden for you and sent for review.", "Flag it")) return;
        await send("report", p, { ref: r.id }); hide(r); render(); toast("Flagged for review.");
      }));
      return el("li", {}, r.img && photo(r.img), el("div", {}, el("b", {}, r.issues.join(", ") || "Other"), el("span", { class: "state" + (r.ticket ? " raised" : "") }, r.ticket ? "Ticket raised" + (r.ticket.no ? `: ${r.ticket.no}` : "") : "Reported"), r.text && el("p", {}, r.text), el("span", { class: "sub" }, `${r.name}, ${ago(r.at)}`), row));
    };
    function photo(img) {
      let i = 0;
      const pic = el("img", { src: Core.photoURL(img), alt: "Photo of the problem", loading: "lazy", referrerpolicy: "no-referrer" });
      const a = el("a", { href: Core.photoURL(img), target: "_blank", rel: "noopener noreferrer", class: "thumb" }, pic);
      pic.onerror = () => { if (++i < img.at.length) { pic.src = a.href = Core.photoURL(img, i); } else a.remove(); };
      return a;
    }

    const d = draft;
    // Changing a report that was already posted starts a new one.
    const edited = () => { if (d.posted) { d.posted = false; post.disabled = false; post.textContent = "Report issue"; } links(); };
    const box = el("textarea", { placeholder: "Details (optional)", maxlength: Core.MAX, "aria-label": "Details", on: { input: () => { d.text = box.value; edited(); } } });
    box.value = draft.text;
    const chips = el("div", { class: "chips" }, (ISSUES[p.kind] || ISSUES.other).map(i => el("button", { type: "button", class: "chip", "aria-pressed": String(draft.issues.has(i)),
      on: { click: e => { d.issues[d.issues.has(i) ? "delete" : "add"](i); e.currentTarget.setAttribute("aria-pressed", String(d.issues.has(i))); edited(); } } }, i)));

    const file = el("input", { type: "file", accept: "image/*", hidden: true, on: { change: () => { if (file.files[0]) addPhoto(d, p, file.files[0]); } } });
    const ph = d.photo, shot = el("div", { class: "shot" });
    if (!ph) shot.append(btn([icon("Camera"), "Add photo"], "cam", () => file.click()), file);
    else shot.append(el("img", { src: ph.url, alt: "Your photo" }), el("div", {}, el("span", { class: "sub" }, ph.state === "busy" ? "Uploading…" : ph.state === "bad" ? "Upload failed" : "Photo added. Anyone can see it."),
      el("div", { class: "links" }, ph.state === "bad" && btn("Try again", "small", () => push(d, p)), btn("Remove", "small quiet", () => { d.photo = null; if (ph.img) erase(ph.img); if (d.posted) d.posted = false; render(); }))));

    const msg = () => Core.message({ title: p.title, ward: w && `${w.no} ${w.name}`, city: w && `Bengaluru ${w.corp}`, mine, issues: [...d.issues], text: d.text.trim(),
      photo: d.photo && d.photo.img ? Core.photoURL(d.photo.img) : "", lat: p.lat, lon: p.lon });
    const subject = () => `${p.title}: ${[...d.issues].join(", ") || "needs attention"}`;
    const live = [];
    function links() { live.forEach(([a, f]) => a.setAttribute("href", f(encodeURIComponent(msg()), encodeURIComponent(subject())))); }
    function contact(label, f, c) {
      const a = el("a", { class: "act " + label.toLowerCase(), rel: "noopener" }, icon(label), label);
      if (label !== "Call") a.addEventListener("click", async e => {
        const q = d.photo;
        if (!q) return;
        const app = window.SkAndroid && window.SkAndroid.sendPhoto && label !== "SMS";
        if (q.state === "busy" && !app) { e.preventDefault(); return toast("Your photo is still uploading. Try again in a moment."); }
        if (q.state === "bad" && !app) toast("The photo did not upload, so it is not in this message.", true);
        if (!app) return;
        e.preventDefault();          // the phone app attaches the picture itself
        window.SkAndroid.sendPhoto(label, label === "Email" ? c.email : c.phone.slice(1), subject(), msg(), await base64(q.blob), a.href);
      });
      live.push([a, f]); return a;
    }
    function badge(c) {
      const id = c.phone.slice(1), v = Core.verified(store, id, r => blocked.people.has(r.by)), mineV = store.get(`${me}|${NS}:contact:${id}`);
      const b = act(el("button", { type: "button", class: "badge" + (v.ok ? " yes" : "") }, v.ok && icon("Check"), v.ok ? "Verified" : "Unverified"), async () => {
        const n = (k, t) => `${k} ${k === 1 ? "person" : "people"} ${t}`;
        const a = await ask(`Did you reach ${c.name}?`, (v.yes || v.no ? `So far ${n(v.yes, "said yes")}, ${n(v.no, "said no")}.` : "Nobody has confirmed this contact yet.")
          + (mineV ? ` You said ${mineV.ok ? "yes" : "no"}.` : "") + " Answer only if you tried it.", [["Yes, it works", "yes", "main"], ["No, it is wrong", "no"], ["Cancel", null]]);
        if (!a) return;
        await send("contact", p, { contact: id, ok: a === "yes" }); toast("Thanks. Your answer is saved.");
      });
      return b;
    }
    const person = (role, c) => el("div", { class: "person" }, el("div", { class: "who" }, el("b", {}, c.name), badge(c)), el("span", { class: "sub" }, role), el("div", { class: "acts" },
      contact("Call", () => "tel:" + c.phone, c), contact("WhatsApp", m => `https://wa.me/${c.phone.slice(1)}?text=${m}`, c),
      contact("SMS", m => `sms:${c.phone}?body=${m}`, c), c.email && contact("Email", (m, s) => `mailto:${c.email}?subject=${s}&body=${m}`, c)));
    const people = [];
    if (w) {
      const e = p.works.length ? p.works[0][0] : -1, we = w.eng.find(x => x.e !== e);
      if (e >= 0) people.push(person("Engineer for this road", off.engineers[e]));
      if (we) people.push(person(w.near ? "Nearest ward engineer" : "Ward engineer", off.engineers[we.e]));
      people.push(person("MLA", off.mla[w.ac]));
    }

    const post = act(btn("Report issue", "main"), async () => {
      if (!d.issues.size && !d.text.trim() && !d.photo) return toast("Pick a problem or add a photo first.", true);
      if (d.photo && d.photo.state !== "ok") return toast(d.photo.state === "busy" ? "Your photo is still uploading. Try again in a moment." : "The photo did not upload. Try again or remove it.", true);
      await send("update", p, { text: d.text.trim(), issues: [...d.issues], img: d.photo && d.photo.img });
      d.posted = true;               // keep the draft, so the contact buttons still carry it
      toast("Reported. Now send it to an engineer below."); render();
    });
    if (d.posted) { post.textContent = "Reported"; post.disabled = true; }
    const url = WEB + `#${p.id}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
    const share = btn("Share", "", () => {
      const text = `${p.title} on Streetkeeper`;
      if (window.SkAndroid) window.SkAndroid.share(text + "\n" + url);
      else if (navigator.share) navigator.share({ title: text, url }).catch(() => {});
      else copy(url, "Link copied.");
    });

    $("body").replaceChildren(...[
      el("h1", {}, p.title),
      w && el("p", { class: "sub" }, `Ward ${w.no}, ${w.name}`),
      open.length > 0 && el("p", { class: "status" }, "Status: " + [raised && `${raised} ${raised === 1 ? "ticket" : "tickets"} raised`, open.length > raised && `${open.length - raised} reported, no ticket yet`].filter(Boolean).join(", ")),
      own,
      (o || open.length > 0) && el("h2", {}, open.length ? `Current issues (${open.length})` : "No current issues"),
      open.length > 0 && el("ul", { class: "issues" }, open.slice(0, 30).map(issue)),
      done.length > 0 && el("h2", {}, `Resolved (${done.length})`),
      done.length > 0 && el("ul", { class: "issues" }, done.slice(0, 5).map(r => el("li", {}, el("div", {}, el("b", {}, r.issues.join(", ") || "Other"), el("span", { class: "state done" }, "Resolved"), el("span", { class: "sub" }, `${r.fix.name}, ${ago(r.fix.at)}`))))),
      el("h2", {}, "Report a problem"), chips, shot, box, el("div", { class: "row" }, post, share),
      el("h2", {}, "Contact"),
      ...(w ? people : [el("p", {}, failed ? "Contacts could not load. Check your connection and reopen this place." : "No officials are listed for this area yet. ",
        !failed && el("a", { href: REPO + "#add-your-city", target: "_blank", rel: "noopener" }, "Add your city"))])].filter(Boolean));
    links();
    $("sheet").hidden = false;
  }
  function addPhoto(d, p, f) {
    d.photo = { state: "busy", url: "", blob: null, img: null }; const q = d.photo;
    if (d.posted) d.posted = false;
    shrink(f).then(b => { q.blob = b; q.url = URL.createObjectURL(b); if (d.photo === q) push(d, p); },
      () => { if (d.photo === q) d.photo = null; toast("That file could not be read as a photo.", true); if (sel === p) render(); });
  }
  async function push(d, p) {
    const q = d.photo, keep = () => { if (sel === p && draft.photo === q) { const y = $("sheet").scrollTop; render().then(() => { $("sheet").scrollTop = y; }); } };
    q.state = "busy"; keep();
    try { q.img = await upload(q.blob); q.state = "ok"; } catch (e) { q.state = "bad"; }
    if (d.photo !== q && q.img) erase(q.img);        // removed while uploading
    keep();
  }

  /* ---------- my places ---------- */
  const ext = (href, t) => el("a", { href, target: "_blank", rel: "noopener" }, t);
  /* r: a record or message that carries place, lat and lon */
  async function goTo(r) {
    close();
    map.jumpTo({ center: [r.lon, r.lat], zoom: 17 });
    await refresh();
    let p = places.get(alias.get(r.place));
    if (!p) try { p = await fromOSM({ lng: r.lon, lat: r.lat }, r.place); } catch (e) { /* reported below */ }
    if (p) select(p); else toast("Could not open that place. Try again.", true);
  }
  $("me").onclick = () => { listen(); myPlaces(); $("sheet").scrollTop = 0; };
  function myPlaces() {
    sel = null; ++turn; paint(); $("hint").textContent = "";
    // New data redraws this screen, but never while a name is being typed.
    view = () => { const a = document.activeElement; if (!(a && a.tagName === "INPUT" && $("sheet").contains(a))) { listen(); const y = $("sheet").scrollTop; myPlaces(); $("sheet").scrollTop = y; } };
    const todo = r => { const id = alias.get(r.place) || r.place, n = Core.openIssues(store, x => (alias.get(x) || x) === id, hidden).length; return n ? `, ${n} open ${n === 1 ? "issue" : "issues"}` : ""; };
    const talks = chats();
    const mine = [...owned.values()].filter(r => r.by === me).sort((a, b) => b.at - a.at);
    const name = el("input", { class: "field", maxlength: 30, "aria-label": "Your public name", on: { change: () => {
      const v = Core.clean(name.value, 30);
      localStorage.setItem("sk.name", v);
      name.value = myName(); toast("Name saved. It shows on your next claim or post.");
    } } });
    name.value = myName();
    $("body").replaceChildren(
      el("h1", {}, "My places"),
      mine.length ? el("ul", { class: "list" }, mine.map(r => el("li", {}, btn(r.title || r.place, "", () => goTo(r)), el("div", { class: "sub" }, "Since " + ago(r.at) + todo(r))))) : el("p", {}, "You do not own anything yet. Close this and tap a road or park on the map."),
      ...(talks.length ? [el("h2", {}, "Messages"), el("ul", { class: "list" }, talks.map(c => el("li", {}, btn([c.name || nameOf(c.peer), c.unread ? el("span", { class: "count" }, String(c.unread)) : ""], "", () => chat(c.peer, c.place, c.name || nameOf(c.peer))),
        el("div", { class: "sub" }, `${c.place.title}: ${c.last.mine ? "You: " : ""}${c.last.text.slice(0, 80)}`))))] : []),
      el("h2", {}, "Your public name"), name,
      el("h2", {}, "Use this account in incognito or on another phone"),
      el("p", { class: "sub" }, "There is no signup, so a new or incognito browser cannot know you. Save your private link and open it there to continue as yourself. Anyone who has it can act as you."),
      el("div", { class: "row" }, btn("Copy my private link", "", copyLink), btn("Use my account", "", async () => { if (await enterKey()) myPlaces(); })),
      el("h2", {}, "About"),
      el("p", { class: "sub" }, "Owning a place here is a volunteer promise, not a legal right. Claims, reports and photos are public. Messages are encrypted, though others can see that two accounts wrote to each other. All of it is kept on open Nostr relays and photo hosts, so do not post private details."),
      el("p", { class: "sub" }, "Engineers are taken from public works on ", ext("https://gba.karnataka.gov.in/unified-gis-platform/map", "GBA Naksha"), ", MLAs from the ",
        ext("https://kla.kar.nic.in/assembly/member/16membersaddress_eng.pdf", "Karnataka Legislative Assembly"), ". Map data © OpenStreetMap contributors. ", ext(REPO + "/issues/new?title=Wrong%20contact", "Report a wrong contact"), "."));
    $("sheet").hidden = false;
  }
  const nameOf = pk => { const r = [...store.values()].filter(x => x.by === pk && x.name).sort((a, b) => b.at - a.at)[0]; return r ? r.name : Core.autoName(pk); };

  // Website only: the Android app already carries its own files.
  if ("serviceWorker" in navigator && !window.SkAndroid) navigator.serviceWorker.register("sw.js").catch(() => {});

  /* ---------- search and location ---------- */
  $("search").onsubmit = async e => {
    e.preventDefault(); $("q").blur();
    const q = $("q").value.trim(), R = $("results");
    if (!q) return;
    const b = map.getBounds(), box = [b.getWest() - 0.2, b.getNorth() + 0.2, b.getEast() + 0.2, b.getSouth() - 0.2].join(",");
    let r;
    try { r = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&viewbox=${box}&q=${encodeURIComponent(q)}`); }
    catch (err) { return toast("Search failed. Check your connection.", true); }
    R.replaceChildren(...(r.length ? r.map(x => el("li", {}, el("button", { type: "button", on: { click: () => { R.hidden = true; close(); map.jumpTo({ center: [+x.lon, +x.lat], zoom: 16.5 }); } } }, x.display_name)))
      : [el("li", { class: "none" }, `Nothing found for “${q}”.`)]));
    R.hidden = false;
  };
  $("q").addEventListener("input", () => { if (!$("q").value) $("results").hidden = true; });
  let dot;
  $("locate").onclick = () => {
    if (!navigator.geolocation) return toast("Location is not available on this device.", true);
    navigator.geolocation.getCurrentPosition(g => {
      const c = [g.coords.longitude, g.coords.latitude];
      if (!dot) dot = new maplibregl.Marker({ color: "#2f6fed" });
      dot.setLngLat(c).addTo(map); map.jumpTo({ center: c, zoom: 17 });
    }, () => toast("Could not get your location. Check that location is on and allowed.", true), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  };
  linkIn();
})();
