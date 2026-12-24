/* A fresh start, once per device: when RESET changes, the account on this device is replaced by a new one,
   and everything the old account posted is deleted from the relays and the photo hosts.
   app.js imports this first, so account.js finds nothing left and makes a new account. */
import { APP, RELAYS } from "./config.js";
import { HOSTS, KIND, PHOTO_SCHEME } from "./core.js";
import * as storage from "./storage.js";
import { readAll } from "./relay.js";

const RESET = "1", TRIES = 8, PHOTO_TRIES = 3, WAIT = 10000;
const N = window.NostrTools, KEY = /^[0-9a-f]{64}$/;
const keysIn = list => (Array.isArray(list) ? list : []).filter(k => typeof k === "string" && KEY.test(k));
const unhex = h => Uint8Array.from(h.match(/../g), b => parseInt(b, 16));
const now = () => Math.floor(Date.now() / 1000);

export let happened = false;
if (storage.get("reset") !== RESET) {
  const old = keysIn([storage.get("key"), ...keysIn(storage.getJSON("old", []))]);
  if (old.length) {
    happened = true;
    storage.drop("key", "old", "name", "new", "save", "view", "hidden", "blocked", "read");
    storage.setJSON("wipe", { keys: [...new Set(old)], tries: 0 });      // kept until everything is deleted
  }
  storage.set("reset", RESET);
}

async function relays() {
  const all = await Promise.allSettled(RELAYS.map(async url => { const r = new N.Relay(url); await Promise.race([r.connect(), new Promise((_, no) => setTimeout(no, WAIT))]); return r; }));
  return all.filter(r => r.status === "fulfilled").map(r => r.value);
}
/* Only this app's records: someone may have opened the app with a key they also use elsewhere. */
const ours = e => e.content !== "" && e.tags.some(t => t[0] === "t" && (t[1] === APP || String(t[1]).startsWith(APP + "-")));
async function find(open, by) {
  const found = new Map();
  const read = await Promise.all(open.map(r => readAll(r, { kinds: [KIND], authors: [by] }, new Map(), e => { if (e.pubkey === by && ours(e)) found.set(e.id, e); }).catch(() => false)));
  return { all: read.length === RELAYS.length && read.every(Boolean), found: [...found.values()] };
}
async function erasePhotos(events, secret) {
  const at = new Map();
  for (const e of events) try { const { img } = JSON.parse(e.content); if (img && KEY.test(img.sha)) at.set(img.sha, HOSTS.filter(h => (img.at || []).includes(h))); } catch (x) { /* no photo in it */ }
  const gone = await Promise.all([...at].flatMap(([sha, hosts]) => hosts.map(async host => {
    const pass = N.finalizeEvent({ kind: 24242, created_at: now() - 5, content: "delete photo", tags: [["t", "delete"], ["x", sha], ["expiration", String(now() + 600)]] }, secret);
    try { const r = await fetch(`${PHOTO_SCHEME}${host}/${sha}`, { method: "DELETE", headers: { Authorization: "Nostr " + btoa(JSON.stringify(pass)) }, signal: AbortSignal.timeout(WAIT) }); return r.ok || r.status === 404; }
    catch (x) { return false; }
  })));
  return gone.every(Boolean);
}
/* An empty record takes the place of each old one, for relays that ignore requests to delete. Then ask for deletion. */
async function eraseRecords(events, secret, open) {
  const send = e => Promise.allSettled(open.map(r => r.publish(e))), slots = new Map();
  for (const e of events) { const d = (e.tags.find(t => t[0] === "d") || [])[1] || ""; slots.set(d, Math.max(slots.get(d) || 0, e.created_at)); }
  const by = N.getPublicKey(secret);
  let last = now();
  for (const [d, at] of slots) {
    const time = Math.max(now(), at + 1); last = Math.max(last, time);
    await send(N.finalizeEvent({ kind: KIND, created_at: time, tags: [["d", d], ["expiration", String(time + 3600)]], content: "" }, secret));
  }
  await send(N.finalizeEvent({ kind: 5, created_at: last, tags: [...events.map(e => ["e", e.id]), ...[...slots.keys()].map(d => ["a", `${KIND}:${by}:${d}`]), ["k", String(KIND)]], content: "" }, secret));
}
/* Deletes what the old accounts posted. What fails is tried again on the next visits. */
export async function clear() {
  const job = storage.getJSON("wipe", null), keys = keysIn(job && job.keys), tries = (job && +job.tries) || 0;
  if (!keys.length || tries >= TRIES) return storage.drop("wipe");
  storage.setJSON("wipe", { keys, tries: tries + 1 });
  const open = await relays(), left = [];
  for (const k of keys) {
    const secret = unhex(k), by = N.getPublicKey(secret), { all, found } = await find(open, by);
    // Photos first: once the records are gone, nobody knows which photos there were.
    if (found.length && (await erasePhotos(found, secret) || tries >= PHOTO_TRIES)) await eraseRecords(found, secret, open);
    if (!all || (await find(open, by)).found.length) left.push(k);
  }
  open.forEach(r => r.close());
  if (left.length) storage.setJSON("wipe", { keys: left, tries: tries + 1 }); else storage.drop("wipe");
}
