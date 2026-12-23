/* Reads reports of wrong contacts from the relays and files them as issues. Run hourly by the private nammuru-reports project.
   Needs Node 22, INBOX_KEY (the secret key), GH_TOKEN and GITHUB_REPOSITORY. NS_SUFFIX reads a test's reports instead. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { KIND, parse, wrongReport } from "../web/js/core.js";
import { listed, plan } from "./reports.mjs";

const file = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const N = vm.runInThisContext(file("web/vendor/nostr.bundle.js") + "\n;NostrTools");
const config = file("web/js/config.js"), relays = JSON.parse(config.match(/RELAYS = (\[.*?\])/)[1]), inbox = config.match(/INBOX = "(\w+)"/)[1];
const test = process.env.NS_SUFFIX || "", ns = "streetkeeper" + (test ? "-" + test : "");
if (test && !/^[a-z0-9-]{1,30}$/.test(test)) throw new Error("bad test name");
const secret = Uint8Array.from(process.env.INBOX_KEY.trim().match(/../g), h => parseInt(h, 16));
if (N.getPublicKey(secret) !== inbox) throw new Error("INBOX_KEY does not belong to the key in config.js");
const DAYS = 14, WAIT = 20000, LIMIT = 500;

function read(url) {
  return new Promise(done => {
    const got = [], ws = new WebSocket(url), end = ok => { clearTimeout(timer); try { ws.close(); } catch { /* closed */ } done({ url, ok, got }); };
    const timer = setTimeout(() => end(false), WAIT);
    ws.onopen = () => ws.send(JSON.stringify(["REQ", "wrong", { kinds: [KIND], "#p": [inbox], "#g": ["wrong"], since: Math.floor(Date.now() / 1000) - DAYS * 86400, limit: LIMIT }]));
    ws.onmessage = e => { try { const m = JSON.parse(e.data); if (m[0] === "EVENT") got.push(m[2]); else if (m[0] === "EOSE") end(true); else if (m[0] === "CLOSED") end(false); } catch { /* not for us */ } };
    ws.onerror = () => end(false);
  });
}
const repo = process.env.GITHUB_REPOSITORY;
async function api(path, body) {
  const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { Authorization: "Bearer " + process.env.GH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "nammuru-reports" } });
  if (!r.ok) throw new Error(`GitHub ${path.split("?")[0]} ${r.status}`);
  return r.json();
}
async function all(path) { const out = []; for (let p = 1; ; p++) { const a = await api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${p}`); out.push(...a); if (a.length < 100) return out; } }

const answers = await Promise.all(relays.map(read));
answers.forEach(a => console.log(a.url, a.ok ? "answered" : "failed", a.got.length));
if (!answers.some(a => a.ok)) throw new Error("no relay answered");
const banned = new Set(JSON.parse(file("web/blocklist.json")).people), events = new Map(answers.flatMap(a => a.got).map(e => [e.id, e])), reports = [];
for (const e of events.values()) {
  try {
    if (banned.has(e.pubkey) || !N.verifyEvent(e)) continue;
    const r = parse(e, Date.now() / 1000, ns);
    if (!r || r.type !== "wrong" || r.to !== inbox) continue;
    const w = wrongReport(N.nip44.decrypt(r.box, N.nip44.getConversationKey(secret, r.by)));
    if (w) reports.push({ ...w, id: r.id, by: r.by, at: r.at });
  } catch { /* not a report we can read */ }
}
const people = new Map(JSON.parse(file("web/data/cities.json")).flatMap(c => [...listed(JSON.parse(file(`web/data/${c.id}/officials.json`)))]));
const comments = await all("issues/comments"), issues = (await all("issues?state=all")).map(i => ({ number: i.number, open: i.state === "open",
  text: [i.body || "", ...comments.filter(c => c.issue_url.endsWith("/" + i.number)).map(c => c.body)].join("\n") }));
const { create, comment } = plan(reports, issues, people, !!test);
for (const c of create) await api("issues", { ...c, assignees: [repo.split("/")[0]] });
for (const c of comment) await api(`issues/${c.number}/comments`, { body: c.body });
console.log(`${reports.length} reports read, ${create.length} issues created, ${comment.length} comments added`);
