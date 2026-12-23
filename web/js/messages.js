/* Private messages: only the sender and the receiver can read them. */
import { letter } from "./core.js";
import { me, seal, unseal } from "./account.js";
import { banned, changed, myName, records } from "./store.js";
import { sendMessage } from "./net.js";
import * as storage from "./storage.js";

const PER_SENDER = 200, BATCH = 20, PAUSE = 30;
const shut = new Set(storage.getJSON("blocked", [])), read = storage.getJSON("read", {});
const opened = new Map();            // my key + record id -> message, or null if it cannot be read
const readKey = c => me + c.k;

/* Opening a box takes a few milliseconds, so a flood is opened in small batches, newest first. */
let working = false;
async function openAll(queue) {
  if (working) return;
  working = true;
  for (let i = 0; i < queue.length; i += BATCH) {
    for (const r of queue.slice(i, i + BATCH)) {
      const mine = r.by === me, peer = mine ? r.to : r.by;
      let l = null;
      try { l = letter(unseal(peer, r.box)); } catch (e) { /* not readable */ }
      opened.set(me + r.id, l && { ...l, at: r.at, ms: Number(r.d.split(":").pop()) || 0, id: r.id, mine, peer });
    }
    await new Promise(ok => setTimeout(ok, PAUSE));
  }
  working = false;
  changed();
}
function visible() {
  const per = new Map();
  return [...records.values()].filter(r => r.type === "msg" && (r.by === me || r.to === me) && !shut.has(r.by) && !shut.has(r.to) && !banned(r.by))
    .sort((a, b) => b.at - a.at).filter(r => { const n = (per.get(r.by) || 0) + 1; per.set(r.by, n); return n <= PER_SENDER; });
}
/* One chat per person per place, latest first. */
export function chats() {
  const all = visible(), closed = all.filter(r => !opened.has(me + r.id));
  if (closed.length) openAll(closed);
  const m = new Map();
  for (const l of all.map(r => opened.get(me + r.id)).filter(Boolean)) {
    const k = l.peer + "|" + l.place;
    if (!m.has(k)) m.set(k, { k, peer: l.peer, place: l, list: [] });
    m.get(k).list.push(l);
  }
  for (const c of m.values()) {
    c.list.sort((a, b) => a.at - b.at || a.ms - b.ms); c.last = c.list[c.list.length - 1];
    c.theirs = c.list.filter(l => !l.mine);
    c.name = c.theirs.length ? c.theirs[c.theirs.length - 1].name : "";
    c.unread = c.theirs.filter(l => l.at > (read[readKey(c)] || 0)).length;
  }
  return [...m.values()].sort((a, b) => b.last.at - a.last.at);
}
export const chatWith = (peer, place) => chats().find(c => c.k === peer + "|" + place);
export const unread = () => chats().reduce((n, c) => n + c.unread, 0);
/* Only their messages count: my own clock may be ahead of theirs. */
export function markRead(c) { read[readKey(c)] = Math.max(...c.theirs.map(l => l.at)); storage.setJSON("read", read); }

const saveShut = () => storage.setJSON("blocked", [...shut]);
export function block(peer) { shut.add(peer); saveShut(); changed(); }
/* place: { place, title, lat, lon }. Writing to someone unblocks them. */
export async function write(peer, { place, title, lat, lon }, text) {
  await sendMessage(peer, seal(peer, JSON.stringify({ place, title, lat, lon, name: myName(), text })));
  if (shut.delete(peer)) { saveShut(); changed(); }
}
