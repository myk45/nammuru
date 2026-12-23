/* The officials for a place, with people's votes on whether they can be reached. */
import { verified } from "./core.js";
import { me } from "./account.js";
import { hidden, records } from "./store.js";
import * as net from "./net.js";
import { ask, plural } from "./dom.js";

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
/* One official with people's votes. The contact itself only ever comes from the city data. */
export function resolve(person) {
  const id = person.phone.slice(1);
  return { id, name: person.name, phone: person.phone, email: person.email, votes: verified(records, id, hidden) };
}

const said = (n, what) => `${plural(n, "person", "people")} said ${what}`;
export async function askVote(p, c) {
  const { yes, no } = c.votes, mine = [...records.values()].find(r => r.type === "contact" && r.by === me && r.contact === c.id);
  const a = await ask(`Did you reach ${c.name}?`, (yes || no ? `So far ${said(yes, "yes")}, ${said(no, "no")}.` : "Nobody has confirmed this contact yet.")
    + (mine ? ` You said ${mine.ok ? "yes" : "no"}.` : "") + " Answer only if you tried it.", [["Yes, it works", "yes", "main"], ["No, it is wrong", "no"], ["Cancel", null]]);
  return a && (() => net.vote(p, c.id, a === "yes"));
}
