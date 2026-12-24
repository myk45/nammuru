/* The history of one issue: what was tried, what happened, and a report to share or print. */
import { HOW, MAX, RESULT, issues, photoURL } from "./core.js";
import { BRIDGE, SITE } from "./config.js";
import { me } from "./account.js";
import { box, btn, copy, el, sure, toast } from "./dom.js";
import { displayName, hidden, records } from "./store.js";
import { NOTICE, asText, day, events, kinds, status } from "./report.js";
import { photoBadge } from "./proof.js";
import { gated } from "./gate.js";
import * as contacts from "./contacts.js";
import * as net from "./net.js";
import * as places from "./places.js";

const now = () => Date.now() / 1000;
const name = r => displayName(r.by, r.name);
const iso = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/* Asks what was done. Resolves to the step's fields, or null. */
function askStep(people) {
  const select = (label, options) => el("select", { class: "field", "aria-label": label }, options.map(o => el("option", { value: o }, o || "Not said")));
  const how = select("What you did", HOW), who = select("Who", [...people, "Someone else"]), result = select("What happened", RESULT);
  const today = iso(new Date()), date = el("input", { class: "field", type: "date", "aria-label": "Date", max: today, required: true }), text = el("textarea", { maxlength: MAX, "aria-label": "Details", placeholder: "For example: said it will be done by Friday" });
  date.value = today;
  const rows = [["What you did", how], ["Who", who], ["What happened", result], ["Date", date], ["Details (optional)", text]].map(([l, i]) => el("label", {}, l, i));
  how.addEventListener("change", () => { rows[1].hidden = rows[2].hidden = how.value === "Note"; });
  return box("Add to history", "Everyone can see this. Leave out private details.", rows, [["Save", true, "main"], ["Cancel", null]], () => {
    const note = how.value === "Note", when = date.value === today ? now() : new Date(date.value + "T12:00:00") / 1000;
    return { how: how.value, who: note ? "" : who.value, result: note ? "" : result.value, text: text.value.trim(), when: Math.floor(when) };
  });
}

export function issueScreen(p, id, go) {
  async function draw() {
    const back = btn("Back to " + p.title, "ward", () => go.select(p));
    const r = issues(records, places.same(p), hidden).find(x => x.id === id);
    if (!r) return [el("h1", {}, "This report was deleted"), back];
    let off = null;
    if (p.city) try { off = await places.officials(p.city); } catch (e) { /* the history itself does not need them */ }
    const ward = off && off.wards[p.ward], o = places.ownerOf(p), may = r.by === me || (!!o && o.by === me);
    const where = ward ? `Ward ${ward.no} ${ward.name}, Bengaluru ${ward.corp}` : "", link = SITE + `#${p.id}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

    const add = btn("Add to history", "main", async () => {
      const step = await askStep(off ? contacts.people(p, off).map(([role, x]) => `${x.name} (${role})`) : []);
      if (!step) return;
      if (step.how === "Note" && !step.text) return toast("Write something in the details first.", true);
      add.disabled = true;
      if (await gated(() => net.step(p, r, Date.now(), step))) toast("Added to the history.");
      add.disabled = false;
    });
    const remove = s => btn("Remove", "small quiet", async () => { if (await sure("Remove this entry?", "", "Remove entry") && await gated(() => net.removeStep(p, r, s))) toast("Removed."); });
    const row = x => el("li", {}, el("div", {}, el("span", { class: "sub" }, day(x.at) + (x.late ? `, added ${day(x.late)}` : "")), el("b", {}, x.what), x.text && el("p", {}, x.text),
      el("span", { class: "sub" }, x.by)), x.step && x.step.by === me && remove(x.step));
    function share() {
      const text = asText(r, { title: p.title, where, link, now: now(), name });
      if (BRIDGE) BRIDGE.share(text);
      else if (navigator.share) navigator.share({ title: `${kinds(r)}, ${p.title}`, text }).catch(() => { /* dismissed */ });
      else copy(text, "Report copied. Paste it into a message.");
    }
    const print = () => BRIDGE ? BRIDGE.print(`${kinds(r)}, ${p.title}`) : window.print();
    return [
      back,
      el("h1", {}, kinds(r)),
      el("p", { class: "sub" }, [p.title, where].filter(Boolean).join(", ")),
      el("p", { class: "status" }, status(r, now())),
      r.img && el("img", { class: "evidence", src: photoURL(r.img), alt: "Photo of the problem", referrerpolicy: "no-referrer" }), photoBadge(r),
      r.fix && r.fix.img && el("img", { class: "evidence", src: photoURL(r.fix.img), alt: "Photo after the fix", referrerpolicy: "no-referrer" }), r.fix && photoBadge(r.fix),
      el("div", { class: "row" }, may && add, btn("Share report", "", share), btn("Print or save PDF", "", print)),
      el("h2", {}, "History"),
      el("ol", { class: "history" }, events(r, name).map(row)),
      el("p", { class: "sub" }, NOTICE),
      el("p", { class: "sub onlyprint" }, `Location: ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}. ${link} Report made on ${day(now())} with Nammuru.`)];
  }
  return { draw };
}
