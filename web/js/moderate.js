/* Lists reports that people flagged, for whoever maintains blocklist.json. */
import { KIND, add, parse, photoURL } from "./core.js";
import { NS, RELAYS } from "./config.js";
import { $, el } from "./dom.js";
import { Link, readAll } from "./relay.js";

async function run() {
  const records = new Map(), seen = new Map(), filter = { kinds: [KIND], "#t": [NS] };
  const take = ev => { seen.set(ev.id, ev.created_at); const r = parse(ev, Date.now() / 1000, NS); if (r) add(records, r); };
  const read = await Promise.allSettled(RELAYS.map(async u => readAll(await new Link(u, () => {}).ready, filter, seen, take)));
  if (!read.some(r => r.status === "fulfilled")) throw new Error("no relay");
  const block = await (await fetch("blocklist.json", { cache: "no-store" })).json(), flags = new Map(), all = [...records.values()];
  for (const r of all) if (r.type === "report") flags.set(r.ref, (flags.get(r.ref) || new Set()).add(r.by));
  const rows = all.filter(r => r.type === "update" && flags.has(r.id)).sort((a, b) => flags.get(b.id).size - flags.get(a.id).size);
  $("list").replaceChildren(...rows.map(r => el("li", {}, r.img && el("img", { class: "thumb", src: photoURL(r.img), alt: "" }), el("div", {},
    el("b", {}, `${flags.get(r.id).size} report(s): ${r.title}`), el("p", {}, `${r.issues.join(", ")} ${r.text}`),
    el("code", {}, "posts: " + r.id), el("code", {}, "people: " + r.by), r.img && el("code", {}, "photos: " + r.img.sha),
    (block.posts.includes(r.id) || block.people.includes(r.by)) && el("b", {}, "Blocked")))));
  $("state").textContent = rows.length ? "" : "Nothing has been reported.";
}
run().catch(() => { $("state").textContent = "Could not load reports. Check your connection and reload."; });
