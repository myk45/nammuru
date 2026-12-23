/* My places, my messages and my account. */
import { clean, openIssues } from "./core.js";
import { VERSION } from "./config.js";
import { earlier, publicKey } from "./account.js";
import { ago, btn, el, ext, plural, toast } from "./dom.js";
import { displayName, hidden, myName, records } from "./store.js";
import { become, copyLink, enterKey } from "./gate.js";
import * as messages from "./messages.js";
import * as places from "./places.js";
import * as storage from "./storage.js";
import * as fun from "./fun.js";
import * as sheet from "./sheet.js";

const NAME_MAX = 30;
export function mineScreen(go) {
  function placeRow(r) {
    const id = places.canonical(r.place), p = places.find(id), n = openIssues(records, x => places.canonical(x) === id, hidden).length;
    return el("li", {}, btn((p && p.title) || r.title || r.place, "", () => go.place(r)), el("div", { class: "sub" }, `Since ${ago(r.at)}${n ? ", " + plural(n, "open issue") : ""}`));
  }
  function chatRow(c) {
    const p = places.find(c.place.place);
    return el("li", {}, btn([displayName(c.peer, c.name), c.unread > 0 && el("span", { class: "count" }, String(c.unread))].filter(Boolean), "", () => go.chat(c.peer, c.place, c.name)),
      el("div", { class: "sub" }, `${(p && p.title) || c.place.title}: ${c.last.mine ? "You: " : ""}${c.last.text.slice(0, 80)}`));
  }
  function nameField() {
    const name = el("input", { class: "field", maxlength: NAME_MAX, "aria-label": "Your public name", on: { change: () => {
      storage.set("name", clean(name.value, NAME_MAX));
      name.value = myName(); toast("Name saved. It shows on your next claim or post.");
    } } });
    name.value = myName();
    return name;
  }
  function draw() {
    const mine = places.myClaims(), talks = messages.chats(), old = earlier();
    return [
      el("h1", {}, "My places"),
      mine.length ? el("ul", { class: "list" }, mine.map(placeRow)) : el("p", {}, "You do not own anything yet. Close this and tap a road or park on the map."),
      ...(fun.on() ? [el("h2", {}, "Badges"), el("p", { class: "sub" }, "Only you can see these."), fun.shelf()] : []),
      ...(talks.length ? [el("h2", {}, "Messages"), el("ul", { class: "list" }, talks.map(chatRow))] : []),
      el("h2", {}, "Your public name"), nameField(),
      el("h2", {}, "Use this account in incognito or on another phone"),
      el("p", { class: "sub" }, "There is no signup, so a new or incognito browser cannot know you. Save your private link and open it there to continue as yourself. Anyone who has it can act as you."),
      el("div", { class: "row" }, btn("Copy my private link", "", copyLink), btn("Use my account", "", enterKey)),
      ...(old.length ? [el("h2", {}, "Earlier accounts on this device"), el("div", { class: "row" }, old.map(k => btn("Switch to " + displayName(publicKey(k), ""), "", () => become(k))))] : []),
      el("h2", {}, "Fun mode (experimental)"),
      el("p", { class: "sub" }, "Your places get a mood, small celebrations play when you act, and you can earn badges."),
      el("div", { class: "row" }, btn(fun.on() ? "Turn off fun mode" : "Turn on fun mode", "", () => { fun.set(!fun.on()); toast(fun.on() ? "Fun mode is on." : "Fun mode is off."); sheet.redraw(); })),
      el("h2", {}, "About"),
      el("p", { class: "sub" }, "Owning a place here is a volunteer promise, not a legal right. Claims, reports and photos are public. Messages are encrypted, though others can see that two accounts wrote to each other. All of it is kept on open Nostr relays and photo hosts, so do not post private details."),
      el("p", { class: "sub" }, "Road and division engineers are taken from public works on ", ext("https://gba.karnataka.gov.in/unified-gis-platform/map", "GBA Naksha"),
        ", ward engineers from ", ext("https://bengawalk.com/work/city-officials/", "City Officials by Bengawalk"), " (CC BY 4.0, carried over from the wards before 2025), MLAs from the ",
        ext("https://kla.kar.nic.in/assembly/member/16membersaddress_eng.pdf", "Karnataka Legislative Assembly"), ". Map data © OpenStreetMap contributors. ", "To report a wrong contact, open the place and tap Wrong contact?"),
      el("p", { class: "sub" }, "Version " + VERSION)];
  }
  return { draw };
}
