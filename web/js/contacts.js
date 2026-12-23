/* The officials for a place, with owners' corrections and people's votes applied. */
import { contactEdit, editVotes, email, phone, verified } from "./core.js";
import { me } from "./account.js";
import { hidden, owned, records } from "./store.js";
import * as net from "./net.js";
import { ownerOf } from "./places.js";
import { askText, ask, plural, toast } from "./dom.js";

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
/* What to show for one official at one place. `original` ignores any correction. */
export function resolve(p, person, original) {
  const id = person.phone.slice(1), claim = ownerOf(p);
  const edit = contactEdit(records, id, claim ? claim.place : p.id, owned, hidden);
  const use = original ? null : edit;
  return { id, edit, name: person.name, official: person, shown: use || { phone: person.phone, whatsapp: person.phone, email: person.email },
    voteFor: use ? use.id : id, votes: use ? editVotes(records, use, hidden) : verified(records, id, hidden),
    editedByMe: !!edit && edit.by === me && !!claim && edit.place === claim.place };
}

const said = (n, what) => `${plural(n, "person", "people")} said ${what}`;
export async function askVote(p, c) {
  if (c.shown.by === me) { toast("You edited this contact, so someone else has to confirm it."); return null; }
  const { yes, no } = c.votes, mine = [...records.values()].find(r => r.type === "contact" && r.by === me && r.contact === c.voteFor);
  const a = await ask(`Did you reach ${c.name}?`, (yes || no ? `So far ${said(yes, "yes")}, ${said(no, "no")}.` : "Nobody has confirmed this contact yet.")
    + (mine ? ` You said ${mine.ok ? "yes" : "no"}.` : "") + " Answer only if you tried it.", [["Yes, it works", "yes", "main"], ["No, it is wrong", "no"], ["Cancel", null]]);
  return a && (() => net.vote(p, c.voteFor, a === "yes"));
}
/* Resolves to a function that saves the correction, or null. */
export async function askEdit(p, claim, c) {
  const s = c.shown;
  const got = await askText(`Edit contact for ${c.name}`, "Only enter an official's published details. Everyone can see them, with your name.", [
    { label: "Phone", type: "tel", value: s.phone, maxlength: 20 },
    { label: "WhatsApp (if different)", type: "tel", value: s.whatsapp === s.phone ? "" : s.whatsapp, optional: true, maxlength: 20 },
    { label: "Email", type: "email", value: s.email || "", optional: true, maxlength: 120 }], "Save");
  if (!got) return null;
  const tel = phone(got[0]), wa = got[1] ? phone(got[1]) : tel, mail = got[2] ? email(got[2]) : "";
  if (!tel || !wa) { toast("That is not a full phone number.", true); return null; }
  if (got[2] && !mail) { toast("That is not a valid email address.", true); return null; }
  return () => net.editContact(p, claim.place, c.id, { phone: tel, whatsapp: wa, email: mail });
}
export const removeEdit = (p, claim, c) => net.editContact(p, claim.place, c.id, {});
/* Edits only count while their author owns the place, so follow the claims there too. */
export const editCells = (near, cellOf) => [...records.values()].filter(r => r.type === "edit" && near(r)).map(cellOf);
