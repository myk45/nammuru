/* Settings shared by every page. The release version lives here; Gradle reads it too. */
export const VERSION = "0.7.0";
// The app's first name. Accounts, places and reports are stored under it, so it never changes.
export const APP = "streetkeeper";
// ?ns=... gives tests their own space, so they never touch real claims.
const ns = new URLSearchParams(location.search).get("ns") || "";
export const TESTING = /^[a-z0-9-]{1,30}$/.test(ns);
export const NS = TESTING ? `${APP}-${ns}` : APP;

export const SITE = "https://myk45.github.io/streetkeeper/";
export const REPO = "https://github.com/myk45/streetkeeper";
export const RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://nostr.mom"];
export const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
export const GEOCODER = "https://nominatim.openstreetmap.org/search";
// The Android wrapper serves these same files and adds a small bridge.
export const BRIDGE = window.SkAndroid || null;
