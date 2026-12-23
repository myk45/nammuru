/* The officials for a place, with people's votes on whether they can be reached. */
import { WRONG, verified } from "./core.js";
import { INBOX } from "./config.js";
import { me, seal } from "./account.js";
import { hidden, records, upToDate } from "./store.js";
import * as net from "./net.js";
import { ask, askText, plural } from "./dom.js";

/* The people to show, at most three: [role, official]. The engineer in charge of works on this road, or else of the
   division; the ward's own assistant engineer; and the MLA. */
export function people(p, off) {
  const w = off.wards[p.ward], list = [];
  if (!w) return list;
  const first = p.works.length ? p.works[0][0] : -1, other = w.eng.find(x => x.e !== first), own = (off.assistants || [])[w.ae];
  const division = other && [w.near ? "Nearest division engineer" : "Division engineer", off.engineers[other.e]];
  if (first >= 0) list.push(["Engineer for this road", off.engineers[first]]);
  else if (division) list.push(division);
  if (own) list.push(["Ward engineer", { ...own, name: own.name || `Ward ${w.no} engineer` }]);
  else if (first >= 0 && division) list.push(division);
  if (off.mla[w.ac]) list.push(["MLA", off.mla[w.ac]]);
  return list;
}
/* One official with our corrections and people's votes. A corrected number has another id, so its votes start afresh. */
export function resolve(person) {
  const now = upToDate(person), id = now.phone.slice(1);
  return { ...now, id, votes: verified(records, id, hidden) };
}

const said = (n, what) => `${plural(n, "person", "people")} said ${what}`;
export async function askVote(p, c) {
  const { yes, no } = c.votes, mine = [...records.values()].find(r => r.type === "contact" && r.by === me && r.contact === c.id);
  const a = await ask(`Did you reach ${c.name}?`, (yes || no ? `So far ${said(yes, "yes")}, ${said(no, "no")}.` : "Nobody has confirmed this contact yet.")
    + (mine ? ` You said ${mine.ok ? "yes" : "no"}.` : "") + " Answer only if you tried it.", [["Yes, it works", "yes", "main"], ["No, it is wrong", "no"], ["Cancel", null]]);
  return a && (() => net.vote(p, c.id, a === "yes"));
}
/* Resolves to a function that sends the report, or null. It is encrypted, so a made-up number never reaches anyone. */
export async function askWrong(c, role, ward) {
  const reason = await ask(`What is wrong with ${c.name}?`, `Listed as ${role}, ${c.phone}.`, [...WRONG.map(r => [r, r]), ["Cancel", null]]);
  if (!reason) return null;
  const got = await askText("Do you know the right details?", "All optional. Only the Nammuru team can read this. We check it with an official source before changing anything.", [
    { label: "Right name", optional: true, maxlength: 80 }, { label: "Right phone", type: "tel", optional: true, maxlength: 20 },
    { label: "Right email", type: "email", optional: true, maxlength: 120 }, { label: "Where did you find it?", optional: true, maxlength: 200 }], "Send report");
  if (!got) return null;
  const [name, phone, email, found] = got;
  return () => net.reportWrong(seal(INBOX, JSON.stringify({ contact: c.key, reason, ward: `${ward.no}, ${ward.name}`, name, phone, email, found })));
}
