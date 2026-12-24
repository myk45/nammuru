"use strict";
/* Lets the website open from a home-screen icon with a poor connection.
   Always asks the network first, so an old copy never hides an update. */
const PREFIX = "streetkeeper-", CACHE = PREFIX + "2";
// Every file the page needs to start. tests/shell.py checks that none is missing.
const SHELL = ["./", "style.css", "vendor/maplibre-gl.js", "vendor/maplibre-gl.css", "vendor/nostr.bundle.js", "data/cities.json", "icon.svg",
  "js/account.js", "js/app.js", "js/camera.js", "js/report.js", "js/view-issue.js", "js/config.js", "js/contacts.js", "js/core.js", "js/dom.js",
  "js/flags.js", "js/gate.js", "js/icons.js", "js/map.js", "js/messages.js", "js/net.js", "js/photos.js", "js/picture.js", "js/pins.js", "js/proof.js",
  "js/places.js", "js/relay.js", "js/reset.js", "js/sheet.js", "js/storage.js", "js/store.js", "js/view-chat.js",
  "js/view-mine.js", "js/view-place.js", "js/view-ward.js"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "no-cache" }))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(names => Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), scope = self.registration.scope;
  if (e.request.method !== "GET" || !u.href.startsWith(scope) || u.href.startsWith(scope + "demo/")) return;   // the demo video is too big to keep
  // A page address can carry a private link after the #, so pages are never stored under their own address.
  const page = e.request.mode === "navigate", home = u.pathname === new URL(scope).pathname || u.pathname.endsWith("/index.html");
  const key = page && home ? scope : u.origin + u.pathname;
  // Code files must all come from the same release, so check with the server even if the browser holds a recent copy.
  const fresh = page || u.pathname.startsWith(new URL(scope).pathname + "data/") ? {} : { cache: "no-cache" };
  e.respondWith(fetch(e.request, fresh).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
    return r;
  }).catch(async err => (await (await caches.open(CACHE)).match(key)) || Promise.reject(err)));
});
