"use strict";
/* Lets the website open from a home-screen icon with a poor connection.
   Always tries the network first, so an old copy never hides an update. */
const CACHE = "streetkeeper-1";
const SHELL = ["./", "style.css", "core.js", "app.js", "vendor/maplibre-gl.js", "vendor/maplibre-gl.css", "vendor/nostr.bundle.js", "data/cities.json"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("streetkeeper-") && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async err => (await caches.match(e.request, { ignoreSearch: true })) || Promise.reject(err)));
});
