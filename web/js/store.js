/* Every checked record we know, whoever sent it. The rules are in core.js. */
import { add, autoName, corrected, owners, parse } from "./core.js";
import { BRIDGE, NS, SITE } from "./config.js";
import { me } from "./account.js";
import * as storage from "./storage.js";

export const records = new Map();    // author|slot -> newest record
export const seen = new Map();       // id -> time, for events whose signature was checked
export let owned = new Map();        // place id as claimed -> winning claim

const listeners = [];
export const onChange = f => listeners.push(f);
let pending = null;
export function changed() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    owned = owners(new Map([...records].filter(([, r]) => !blocked.people.has(r.by))));
    listeners.forEach(f => f());
  }, 80);
}

/* Takes an event whose signature was verified. False if it breaks a rule. */
export function take(ev) {
  seen.set(ev.id, ev.created_at);
  const r = parse(ev, Date.now() / 1000, NS);
  if (r && add(records, r)) changed();
  return !!r;
}
export const slot = (by, d) => records.get(by + "|" + d);

/* ---------- names ---------- */
function lastName(by) {
  let last = null;
  for (const r of records.values()) if (r.by === by && r.name && (!last || r.at > last.at)) last = r;
  return last ? last.name : "";
}
export function myName() {
  const n = storage.get("name");
  return n || (n === null && lastName(me)) || autoName(me);   // on a new device it comes back from my own records
}
/* Anyone can pick any name, so the one derived from the key is always shown with it. */
export function displayName(by, name) {
  const auto = autoName(by), n = name || lastName(by);
  return n && n !== auto ? `${n} (${auto})` : auto;
}

/* ---------- moderation: hidden on this device, or blocked for everyone ---------- */
const mute = new Set(storage.getJSON("hidden", []));
let blocked = { posts: new Set(), people: new Set(), photos: new Set() };
export async function loadBlocks() {
  // Read from the site, so a block also reaches phones that have not updated.
  const r = await fetch((BRIDGE ? SITE : "") + "blocklist.json");
  if (!r.ok) throw new Error("blocklist " + r.status);
  const b = await r.json();
  blocked = { posts: new Set(b.posts), people: new Set(b.people), photos: new Set(b.photos) };
  changed();
}
/* Checked corrections to contacts, also read from the site, so a fix needs no new app. */
let fixes = {};
export async function loadCorrections() {
  const r = await fetch((BRIDGE ? SITE : "") + "corrections.json");
  if (!r.ok) throw new Error("corrections " + r.status);
  fixes = await r.json();
  changed();
}
export const upToDate = person => corrected(person, fixes);
export const hidden = r => mute.has(r.id) || blocked.posts.has(r.id) || blocked.people.has(r.by) || !!(r.img && blocked.photos.has(r.img.sha));
export const banned = by => blocked.people.has(by);
export function hide(r) { mute.add(r.id); storage.setJSON("hidden", [...mute].slice(-500)); changed(); }
