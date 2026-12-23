/* The screen for one road, park, lake or bus stop. */
import { MAX, WEIGHT, area, issues, message, photoURL, score } from "./core.js";
import { BRIDGE, REPO, SITE } from "./config.js";
import { me } from "./account.js";
import { ago, btn, copy, el, ext, plural, sure, askText, toast } from "./dom.js";
import { icon } from "./icons.js";
import { displayName, hidden, hide, records } from "./store.js";
import { base64, erase, shrink, upload } from "./photos.js";
import { takePhoto } from "./camera.js";
import { kinds } from "./report.js";
import { gated } from "./gate.js";
import * as contacts from "./contacts.js";
import * as net from "./net.js";
import * as places from "./places.js";
import * as sheet from "./sheet.js";

const PROBLEMS = {
  road: ["Pothole", "Garbage", "Streetlight", "Broken footpath", "Waterlogging", "Open drain", "Fallen tree"],
  lake: ["Garbage", "Sewage", "Encroachment", "Broken fence", "Lighting"],
  "bus stop": ["No shelter", "Broken seat", "Garbage", "Lighting", "No signboard"],
  other: ["Garbage", "Lighting", "Broken equipment", "Plants dying", "Locked gate", "Toilet"] };
const MOST_SHOWN = 30, MOST_RESOLVED = 5;
const now = () => Date.now() / 1000;

/* What someone is writing. Kept per place, so looking elsewhere does not lose it. */
const drafts = new Map();
const blank = () => ({ issues: new Set(), text: "", photo: null, state: "new", key: 0 });   // state: new, saving, posted
function draftFor(p) { if (!drafts.has(p.id)) drafts.set(p.id, blank()); return drafts.get(p.id); }
// Changing a report that was already posted starts a new one.
function touched(d) { if (d.state === "posted") { d.state = "new"; d.key = 0; } }

export const wardScore = (city, ward) => area(records, places.canonical, r => places.wardOf(r, city) === ward, hidden, now());
export const scoreBox = s => el("div", { class: "score " + s.label.toLowerCase(), role: "img", "aria-label": `Condition ${s.n} out of 10, ${s.label}` },
  el("b", {}, String(s.n)), el("span", {}, "/10"), el("em", {}, s.label));

/* go: { chat(peer, place, name), ward(city, index), issue(p, id) }, passed in so screens do not depend on each other. */
export function placeScreen(p, go) {
  const d = draftFor(p), originals = new Set();        // contacts shown without their correction
  const screen = { place: p, draw };
  const update = () => { if (sheet.showing(screen)) sheet.redraw(); };
  /* A button that publishes: blocked while it works, and it says so if it fails. */
  const act = (b, f) => { b.onclick = async () => { b.disabled = true; await f(); b.disabled = false; }; return b; };
  const saves = (b, f, done) => act(b, async () => { if (await gated(f) && done) toast(done); });

  function ownerBox(o, open) {
    if (!o) return el("div", { class: "owner" }, el("strong", {}, "No owner yet"), saves(btn(`Own this ${p.kind}`, "main"), () => net.claim(p), `${p.title} is yours to look after.`));
    const mine = o.by === me;
    const action = mine
      ? act(btn("Give up ownership", "quiet"), async () => {
        if (await sure(`Give up ${p.title}?`, "Someone else can then take it.", "Give it up") && await gated(() => net.release(p, places.same(p)))) toast("Released.");
      })
      : btn("Message owner", "small", () => go.chat(o.by, { place: o.place, title: p.title, lat: p.lat, lon: p.lon }, o.name));
    return el("div", { class: "owner taken" }, el("div", {}, el("strong", {}, mine ? "You own this" : `Owned by ${displayName(o.by, o.name)}`), el("p", { class: "sub" }, "Since " + ago(o.at)), action), scoreBox(score(open, now())));
  }

  function issueRow(r, mine) {
    const author = r.by === me, row = el("div", { class: "links" }, btn("History", "small", () => go.issue(p, r.id)));
    if (author || mine) row.append(saves(btn("Mark as resolved", "small"), () => net.resolve(p, r), "Marked as resolved."),
      act(btn(r.ticket ? "Edit ticket" : "Ticket raised?", "small"), async () => {
        const got = await askText("Ticket raised", "Add this once a complaint is filed with the city. The number is optional and public.",
          [{ label: "Ticket number", placeholder: "Ticket number", maxlength: 30, optional: true, value: r.ticket ? r.ticket.no : "" }], "Save");
        if (got && await gated(() => net.ticket(p, r, got[0]))) toast("Status updated.");
      }));
    if (author) row.append(act(btn("Delete", "small quiet"), async () => {
      if (!await sure("Delete this report?", r.img ? "Its photo is deleted too." : "", "Delete report")) return;
      if (await gated(async () => { await net.withdraw(p, r); if (r.img) await erase(r.img, r.id); })) toast("Deleted.");
    }));
    else row.append(btn("Hide", "small quiet", () => hide(r)), act(btn("Flag", "small quiet"), async () => {
      if (!await sure("Flag this report?", "Use this for abuse or private details. It is hidden for you and sent for review.", "Flag it")) return;
      if (await gated(() => net.flag(p, r))) { hide(r); toast("Flagged for review."); }
    }));
    const status = r.ticket ? "Ticket raised" + (r.ticket.no ? `: ${r.ticket.no}` : "") : "Reported";
    return el("li", {}, r.img && photo(r.img), el("div", {}, el("b", {}, kinds(r)), el("span", { class: "state" + (r.ticket ? " raised" : "") }, status),
      r.text && el("p", {}, r.text), el("span", { class: "sub" }, `${displayName(r.by, r.name)}, ${ago(r.at)}`), row));
  }
  function photo(img) {
    let i = 0;
    const pic = el("img", { src: photoURL(img), alt: "Photo of the problem", loading: "lazy", referrerpolicy: "no-referrer" });
    const a = el("a", { href: photoURL(img), target: "_blank", rel: "noopener noreferrer", class: "thumb" }, pic);
    pic.onerror = () => { if (++i < img.at.length) { pic.src = a.href = photoURL(img, i); } else a.remove(); };
    return a;
  }
  const resolvedRow = r => el("li", {}, el("div", {}, el("b", {}, kinds(r)), el("span", { class: "state done" }, "Resolved"), el("span", { class: "sub" }, `${displayName(r.fix.by, r.fix.name)}, ${ago(r.fix.at)}`), el("div", { class: "links" }, btn("History", "small", () => go.issue(p, r.id)))));

  /* ---------- writing a report ---------- */
  function addPhoto(file) {
    const q = d.photo = { state: "busy", url: "", blob: null, img: null };
    touched(d);
    shrink(file).then(b => { q.blob = b; q.url = URL.createObjectURL(b); if (d.photo === q) sendPhoto(); },
      () => { if (d.photo === q) d.photo = null; toast("That file could not be read as a photo.", true); update(); });
  }
  async function sendPhoto() {
    const q = d.photo;
    q.state = "busy"; update();
    try { q.img = await upload(q.blob); q.state = "ok"; } catch (e) { q.state = "bad"; }
    if (d.photo !== q && q.img) erase(q.img);            // removed while uploading
    update();
  }
  function removePhoto() {
    const q = d.photo;
    d.photo = null; touched(d);
    if (q.img) erase(q.img);
    if (q.url) URL.revokeObjectURL(q.url);
    update();
  }
  const STATE = { busy: "Uploading…", bad: "Upload failed", ok: "Photo added. Anyone can see it." };
  function photoRow() {
    const q = d.photo;
    if (q) return el("div", { class: "shot" }, el("img", { src: q.url || null, alt: "Your photo" }), el("div", {}, el("span", { class: "sub" }, STATE[q.state]),
      el("div", { class: "links" }, q.state === "bad" && btn("Try again", "small", sendPhoto), btn("Remove", "small quiet", removePhoto))));
    const picker = attrs => { const f = el("input", { type: "file", accept: "image/*", hidden: true, ...attrs, on: { change: () => { if (f.files[0]) addPhoto(f.files[0]); } } }); return f; };
    const file = picker();
    // The Android app's own chooser offers both the camera and the gallery.
    if (BRIDGE) return el("div", { class: "shot" }, btn([icon("Camera"), "Add photo"], "cam", () => file.click()), file);
    // Phone browsers may offer only the gallery unless asked for the camera. Computers ignore "capture", so they get our own camera box.
    const phone = matchMedia("(pointer: coarse)").matches, shot = phone && picker({ capture: "environment" });
    const take = act(btn([icon("Camera"), "Take photo"], "cam"), async () => {
      if (phone) return shot.click();
      const picture = await takePhoto();
      if (picture) addPhoto(picture);
    });
    return el("div", { class: "shot" }, take, btn("Choose photo", "", () => file.click()), file, shot);
  }
  async function post() {
    if (!d.issues.size && !d.text.trim() && !d.photo) return toast("Pick a problem or add a photo first.", true);
    if (d.photo && d.photo.state !== "ok") return toast(d.photo.state === "busy" ? "Your photo is still uploading. Try again in a moment." : "The photo did not upload. Try again or remove it.", true);
    d.state = "saving"; d.key = d.key || Date.now();     // a retry reuses the key, so it is never posted twice
    update();
    const key = d.key, sent = await gated(() => net.report(p, key, { text: d.text.trim(), issues: [...d.issues], img: d.photo && d.photo.img }));
    if (d.key === key) d.state = sent ? "posted" : "new";   // the draft stays, so the contact buttons still carry it
    if (sent) toast("Reported. Now send it to an engineer below.");
    update();
  }

  /* ---------- contacting someone ---------- */
  function contactRows(off, ward, o) {
    const mine = !!o && o.by === me, live = [];
    const text = () => message({ title: p.title, ward: `${ward.no} ${ward.name}`, city: `Bengaluru ${ward.corp}`, mine, issues: [...d.issues], text: d.text.trim(),
      photo: d.photo && d.photo.img ? photoURL(d.photo.img) : "", lat: p.lat, lon: p.lon });
    const subject = () => `${p.title}: ${[...d.issues].join(", ") || "needs attention"}`;
    const relink = () => live.forEach(([a, f]) => a.setAttribute("href", f(encodeURIComponent(text()), encodeURIComponent(subject()))));

    function button(label, to, href) {
      const a = el("a", { class: "act " + label.toLowerCase(), rel: "noopener" }, icon(label), label);
      if (label !== "Call") a.addEventListener("click", async e => {
        const q = d.photo;
        if (!q) return;
        const attaches = BRIDGE && BRIDGE.sendPhoto && label !== "SMS" && q.blob;   // the Android app attaches the picture itself
        if (q.state === "busy" && !attaches) { e.preventDefault(); return toast("Your photo is still uploading. Try again in a moment."); }
        if (q.state === "bad" && !attaches) toast("The photo did not upload, so it is not in this message.", true);
        if (!attaches) return;
        e.preventDefault();
        BRIDGE.sendPhoto(label, to, subject(), text(), await base64(q.blob), a.href);
      });
      live.push([a, href]);
      return a;
    }
    function row([role, person]) {
      const c = contacts.resolve(p, person, originals.has(person.phone)), s = c.shown, digits = s.whatsapp.slice(1), ok = c.votes.ok;
      const badge = act(el("button", { type: "button", class: "badge" + (ok ? " yes" : "") }, ok && icon("Check"), ok ? "Verified" : "Unverified"), async () => {
        const save = await contacts.askVote(p, c);
        if (save && await gated(save)) toast("Thanks. Your answer is saved.");
      });
      const swap = () => { if (originals.delete(person.phone) === false) originals.add(person.phone); update(); };
      const notes = el("div", { class: "links" },
        c.edit && el("span", { class: "sub note" }, originals.has(person.phone) ? "Official contact" : `Edited by ${c.editedByMe ? "you" : displayName(c.edit.by, c.edit.name)}`),
        c.edit && btn(originals.has(person.phone) ? "Show edited" : "Show official", "small quiet", swap),
        mine && !ok && act(btn("Edit contact", "small quiet"), async () => {
          const save = await contacts.askEdit(p, o, c);
          if (save && await gated(save)) { originals.delete(person.phone); toast("Contact updated."); }
        }),
        c.editedByMe && act(btn("Remove edit", "small quiet"), async () => {
          if (await sure("Remove your edit?", "The official contact is shown again.", "Remove edit") && await gated(() => contacts.removeEdit(p, o, c))) toast("Edit removed.");
        }));
      return el("div", { class: "person" }, el("div", { class: "who" }, el("b", {}, c.name), badge), el("span", { class: "sub" }, role), el("div", { class: "acts" },
        button("Call", s.phone, () => "tel:" + s.phone), button("WhatsApp", digits, m => `https://wa.me/${digits}?text=${m}`),
        button("SMS", s.phone, m => `sms:${s.phone}?body=${m}`), s.email && button("Email", s.email, (m, t) => `mailto:${s.email}?subject=${t}&body=${m}`)), notes.childElementCount > 0 && notes);
    }
    /* Nobody holds the seat, so say that, and offer the corporation's control room instead. */
    function vacancy() {
      const line = off.corporations[ward.corp];
      return el("div", { class: "person vacant" }, el("div", { class: "who" }, el("b", {}, "No corporator")), el("span", { class: "sub" }, "Corporator"),
        el("p", {}, off.corporator_vacant.contact), line && el("a", { class: "act call", href: "tel:" + line.phone }, icon("Call"), `Call ${ward.corp} corporation`));
    }
    const rows = [];
    for (const x of contacts.people(p, off)) {
      if (x[0] === "MLA" && off.corporator_vacant) rows.push(vacancy());
      rows.push(row(x));
    }
    relink();
    return { rows, relink };
  }
  function share() {
    const url = SITE + `#${p.id}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, text = `${p.title} on Nammuru`;
    if (BRIDGE) BRIDGE.share(text + "\n" + url);
    else if (navigator.share) navigator.share({ title: text, url }).catch(() => { /* dismissed */ });
    else copy(url, "Link copied.");
  }

  /* ---------- the whole screen ---------- */
  async function draw() {
    let off = null, failed = false;
    if (p.city) try { off = await places.officials(p.city); } catch (e) { failed = true; }
    const ward = off && off.wards[p.ward], o = places.ownerOf(p), mine = !!o && o.by === me;
    const all = issues(records, places.same(p), hidden), open = all.filter(r => !r.fix), done = all.filter(r => r.fix).sort((a, b) => b.fix.at - a.fix.at);
    const raised = open.filter(r => r.ticket).length, waiting = open.length - raised;
    const reach = ward ? contactRows(off, ward, o) : { rows: [], relink: () => {} };

    const report = btn({ new: "Report issue", saving: "Saving…", posted: "Reported" }[d.state], "main", post);
    report.disabled = d.state !== "new";
    const edited = () => { touched(d); report.disabled = d.state !== "new"; report.textContent = d.state === "saving" ? "Saving…" : "Report issue"; reach.relink(); };
    const chips = el("div", { class: "chips", role: "group", "aria-label": "Problem" }, (PROBLEMS[p.kind] || PROBLEMS.other).filter(i => i in WEIGHT).map(i =>
      el("button", { type: "button", class: "chip", "aria-pressed": String(d.issues.has(i)), on: { click: e => {
        d.issues[d.issues.has(i) ? "delete" : "add"](i); e.currentTarget.setAttribute("aria-pressed", String(d.issues.has(i))); edited();
      } } }, i)));
    const details = el("textarea", { placeholder: "Details (optional)", maxlength: MAX, "aria-label": "Details", on: { input: () => { d.text = details.value; edited(); } } });
    details.value = d.text;

    const ws = ward && wardScore(p.city, p.ward);
    return [
      el("h1", {}, p.title),
      ward && btn(`Ward ${ward.no}, ${ward.name}${ws.score ? `: ${ws.score.n}/10` : ": NA"}`, "ward", () => go.ward(p.city, p.ward)),
      open.length > 0 && el("p", { class: "status" }, "Status: " + [raised && `${plural(raised, "ticket")} raised`, waiting && `${waiting} reported, no ticket yet`].filter(Boolean).join(", ")),
      ownerBox(o, open),
      (o || open.length > 0) && el("h2", {}, open.length ? `Current issues (${open.length})` : "No current issues"),
      open.length > 0 && el("ul", { class: "issues" }, open.slice(0, MOST_SHOWN).map(r => issueRow(r, mine))),
      done.length > 0 && el("h2", {}, `Resolved (${done.length})`),
      done.length > 0 && el("ul", { class: "issues" }, done.slice(0, MOST_RESOLVED).map(resolvedRow)),
      el("h2", {}, "Report a problem"), chips, photoRow(), details, el("div", { class: "row" }, report, btn("Share", "", share)),
      el("h2", {}, "Contact"),
      ...(ward ? reach.rows : [el("p", {}, failed ? "Contacts could not load. Check your connection and reopen this place." : "No officials are listed for this area yet. ", !failed && ext(REPO + "#add-your-city", "Add your city"))])];
  }
  return screen;
}
