/* The screen for one conversation. */
import { MAX } from "./core.js";
import { me } from "./account.js";
import { ago, btn, el, sure, toast } from "./dom.js";
import { displayName } from "./store.js";
import { gated } from "./gate.js";
import * as messages from "./messages.js";
import * as places from "./places.js";

/* place: { place, title, lat, lon } */
export function chatScreen(peer, place, name, go) {
  const list = el("ul", { class: "chat", "aria-label": "Messages", "aria-live": "polite" });
  const box = el("textarea", { placeholder: "Write a message", maxlength: MAX, "aria-label": "Message" });
  const heading = el("h1", {}, displayName(peer, name));
  let shown = null;
  function update() {
    const c = messages.chatWith(peer, place.place), all = c ? c.list : [];
    if (c && c.unread) { messages.markRead(c); go.unread(); }
    const ids = all.map(x => x.id).join();
    if (ids === shown) return;
    shown = ids;
    if (c && c.name) heading.textContent = displayName(peer, c.name);   // they may have changed it
    list.replaceChildren(...(all.length ? all.map(x => el("li", { class: x.mine ? "mine" : "" }, x.text, el("span", {}, ago(x.at)))) : [el("li", { class: "none" }, "No messages yet.")]));
    list.scrollTop = list.scrollHeight;
  }
  const send = btn("Send", "main", async () => {
    const text = box.value.trim();
    if (!text) return;
    if (peer === me) return toast("This place is yours.", true);
    send.disabled = true;
    if (await gated(() => messages.write(peer, place, text))) { box.value = ""; update(); }
    send.disabled = false;
  });
  const block = btn("Block", "small quiet", async () => {
    if (!await sure("Block this person?", "You will not see their messages on this device again.", "Block")) return;
    messages.block(peer); go.mine(); toast("Blocked.");
  });
  // The sender chose the title in a message, so prefer the map's own.
  const known = places.find(place.place), title = (known && known.title) || place.title || "Open place";
  return {
    update,
    draw() {
      setTimeout(update);            // after it is on the page, so it can scroll to the end
      return [heading, el("div", { class: "links" }, btn(title, "small quiet", () => go.place(place)), block),
        list, box, el("div", { class: "row" }, send), el("p", { class: "sub" }, "Only the two of you can read this. They see it when they next open Streetkeeper.")];
    } };
}
