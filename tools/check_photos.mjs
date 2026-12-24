/* Checks new photos with a vision model on this machine and publishes signed answers, which the app shows. Run by .github/workflows/check-photos.yml.
   Needs Node 22, Ollama with a vision model, and CHECK_KEY (the secret key of CHECKER in core.js). NS_SUFFIX checks a test's photos instead.
   With --count it only says how many are waiting, which needs neither the model nor the key. */
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { CHECKER, KIND, add, geohash, issues, needsPhoto, parse, photoURL } from "../web/js/core.js";
import { PHOTO_CHECK } from "../web/js/flags.js";
import * as judge from "./judge.mjs";

if (!PHOTO_CHECK) {
  console.log("Photo checking is switched off in web/js/flags.js.");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "waiting=0\n");
  process.exit(0);
}
const file = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const N = vm.runInThisContext(file("web/vendor/nostr.bundle.js") + "\n;NostrTools");
const relays = JSON.parse(file("web/js/config.js").match(/RELAYS = (\[.*?\])/)[1]), test = process.env.NS_SUFFIX || "", ns = "streetkeeper" + (test ? "-" + test : "");
if (test && !/^[a-z0-9-]{1,30}$/.test(test)) throw new Error("bad test name");
const COUNT = process.argv.includes("--count"), secret = COUNT ? null : Uint8Array.from(process.env.CHECK_KEY.trim().match(/../g), h => parseInt(h, 16));
if (!COUNT && N.getPublicKey(secret) !== CHECKER) throw new Error("CHECK_KEY does not belong to the key in core.js");
const DAYS = 30, PAGE = 500, PAGES = 20, WAIT = 15000, BIGGEST = 3e6, MOST = 30, EACH = 10, MEMORY = 4e6, LONGEST = 30 * 60000, start = Date.now(), now = () => Math.floor(Date.now() / 1000);

const free = +(readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/) || [])[1];
if (!COUNT && free < MEMORY) { console.log(`Skipped: only ${Math.round(free / 1e6)} GB of memory is free. The next run tries again.`); process.exit(0); }

/* ---------- relays ---------- */
function talk(url, message, each) {
  return new Promise(done => {
    const ws = new WebSocket(url), end = ok => { clearTimeout(timer); try { ws.close(); } catch { /* closed */ } done(ok); }, timer = setTimeout(() => end(false), WAIT);
    ws.onopen = () => ws.send(JSON.stringify(message));
    ws.onmessage = e => { try { const got = each(JSON.parse(e.data)); if (got !== undefined) end(got); } catch { /* not for us */ } };
    ws.onerror = () => end(false);
  });
}
async function read(url) {
  const all = [];
  let until = now() + 600;
  for (let i = 0; i < PAGES; i++) {
    const page = [], ok = await talk(url, ["REQ", "photos", { kinds: [KIND], "#t": [ns], since: now() - DAYS * 86400, until, limit: PAGE }], m => { if (m[0] === "EVENT") page.push(m[2]); else if (m[0] === "EOSE") return true; else if (m[0] === "CLOSED") return false; });
    const fresh = page.filter(e => !all.some(o => o.id === e.id));
    all.push(...fresh);
    if (!ok) return { url, ok: false, all };
    if (!fresh.length) break;
    until = Math.min(...page.map(e => e.created_at));
  }
  return { url, ok: true, all };
}
const got = await Promise.all(relays.map(read)), store = new Map(), known = new Set();
for (const g of got) console.log(`${g.url}: ${g.ok ? "" : "FAILED after "}${g.all.length} records`);
if (!got.some(g => g.ok)) throw new Error("no relay answered");
for (const e of got.flatMap(g => g.all)) {
  if (known.has(e.id) || !N.verifyEvent(e)) continue;
  known.add(e.id);
  const r = parse(e, now(), ns);
  if (r) add(store, r);
}

/* ---------- what is waiting ---------- */
const jobs = [], uses = [...store.values()].filter(r => needsPhoto(r)).sort((a, b) => a.at - b.at);
for (const place of new Set(uses.map(r => r.place))) for (const r of issues(store, p => p === place, () => false)) {
  if (needsPhoto(r) && !r.check) jobs.push({ r, target: r });
  const f = r.fix || r.claim;
  if (f && needsPhoto(f) && !f.check) jobs.push({ r, target: f, isFix: true });
}
jobs.sort((a, b) => a.target.at - b.target.at);
const count = new Map(), turn = jobs.filter(j => { const n = (count.get(j.target.by) || 0) + 1; count.set(j.target.by, n); return n <= EACH; }).slice(0, MOST);
console.log(`${jobs.length} photos waiting, ${turn.length} in this round`);
if (COUNT) { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `waiting=${turn.length}\n`); process.exit(0); }

/* ---------- checking ---------- */
/* Some hosts forward to their own storage address. Following that anywhere would let a host point us at this computer's own network. */
async function open(address) {
  const site = h => h.split(".").slice(-2).join("."), home = site(new URL(address).hostname);
  for (let hop = 0; hop < 3; hop++) {
    const r = await fetch(address, { signal: AbortSignal.timeout(WAIT), redirect: "manual" });
    if (r.status < 300 || r.status > 399) return r;
    const to = new URL(r.headers.get("location"), address);
    if (to.protocol !== "https:" || to.port || site(to.hostname) !== home) throw new Error("forwarded to " + to.hostname);
    address = to.href;
  }
  throw new Error("forwarded too often");
}
async function photo(img) {
  for (let i = 0; i < img.at.length; i++) try {
    const r = await open(photoURL(img, i));
    if (!r.ok) throw new Error("answered " + r.status);
    const parts = []; let size = 0;
    for await (const part of r.body) { size += part.length; if (size > BIGGEST) throw new Error("too big"); parts.push(part); }
    const b = Buffer.concat(parts);
    // The address is the photo's fingerprint, so a host cannot swap it. Only JPEG goes to the model: the app sends nothing else.
    if (createHash("sha256").update(b).digest("hex") === img.sha && b[0] === 0xff && b[1] === 0xd8) return b;
    throw new Error("not the photo that was sent");
  } catch (e) { console.log(`  ${img.at[i]}: ${JSON.stringify(e.message).slice(0, 100)}`); }      // try the other copy
  return null;
}
// The same file used earlier by someone else, or for another place, proves nothing here.
const reused = t => uses.some(u => u.id !== t.id && u.img && u.img.sha === t.img.sha && u.at < t.at && u.place !== t.place) || uses.some(u => u.type === t.type && u.id !== t.id && u.img && u.img.sha === t.img.sha && u.at < t.at && u.by !== t.by && !(t.ref && u.ref === t.ref));     // an owner who confirms a fix sends its photo again
async function decide({ r, target, isFix }) {
  if (reused(target)) return { verdict: "no", seen: "this photo was used before" };
  if (isFix && r.img && r.img.sha === target.img.sha) return { verdict: "no", seen: "the same photo as the report" };
  const shown = await photo(target.img);
  if (!shown) return null;
  if (!isFix) return judge.report(shown, r.issues, r.text);
  const before = r.img && await photo(r.img);
  return before ? judge.fix(before, shown, r.issues, r.text) : { verdict: "unsure", seen: "there is no photo from before to compare with" };
}
async function publish(t, verdict) {
  const tags = [["d", `${ns}:check:${t.id}`], ["t", ns], ["g", geohash(t.lat, t.lon, 4)]];
  if (test) tags.push(["expiration", String(now() + 86400)]);
  const e = N.finalizeEvent({ kind: KIND, created_at: now(), tags, content: JSON.stringify({ v: 2, type: "check", place: t.place, lat: t.lat, lon: t.lon, ref: t.id, verdict }) }, secret);
  if (!parse(e, now(), ns)) throw new Error("our own rules refuse this check");
  const saved = await Promise.all(relays.map(u => talk(u, ["EVENT", e], m => m[0] === "OK" && m[1] === e.id ? !!m[2] : undefined)));
  return saved.filter(Boolean).length;
}
let failed = 0;
for (const j of turn) {
  if (Date.now() - start > LONGEST) { console.log("Time is up. The next run goes on."); break; }
  const began = Date.now(), name = `${j.isFix ? "fix" : "report"} ${j.target.id.slice(0, 8)} ${j.r.issues.join("+") || "Other"}`;
  try {
    const a = await decide(j);
    if (!a) { console.log(`${name}: photo not available yet`); continue; }
    const saved = await publish(j.target, a.verdict);
    // One line each, without control characters, so a photo cannot write commands into the log.
    console.log(`${name}: ${a.verdict} in ${((Date.now() - began) / 1000).toFixed(0)}s, on ${saved} relays. ${JSON.stringify(a.seen).slice(0, 200)}`);
    if (!saved) failed++;
  } catch (e) { failed++; console.log(`${name}: ${JSON.stringify(e.message).slice(0, 200)}`); if (failed > 2) break; }
}
process.exit(failed ? 1 : 0);
