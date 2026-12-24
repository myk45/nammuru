/* Marking a problem as fixed: a new photo of the same spot, shown beside the one from the report. */
import { photoURL } from "./core.js";
import { box, el, toast } from "./dom.js";
import { icon } from "./icons.js";
import { checked } from "./report.js";
import { photoButtons } from "./camera.js";
import { erase, shrink, upload } from "./photos.js";

/* What the photo check says about a report or a fix. It shows as being processed until the check has run. */
export const photoBadge = r => checked(r) && el("span", { class: "photo " + (r.check || "busy") }, r.check === "yes" && icon("Check"), checked(r));
const picture = (src, text) => el("figure", {}, el("img", { src, alt: text + " photo", referrerpolicy: "no-referrer" }), el("figcaption", {}, text));
/* Resolves to the uploaded photo, or null. */
export async function askFix(r) {
  let img = null, turn = 0, url = "";
  const note = el("p", { class: "sub", role: "status" }), after = el("div", {}), pick = el("div", { class: "shot" });
  async function got(file) {
    const my = ++turn, old = img;
    img = null; send.disabled = true; note.textContent = "Uploading…";
    if (old) erase(old);
    try {
      const blob = await shrink(file);
      if (my !== turn) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob); after.replaceChildren(picture(url, "After"));
      const sent = await upload(blob);
      if (my !== turn) return erase(sent);
      img = sent; send.disabled = false; note.textContent = "Photo added. Anyone can see it.";
    } catch (e) { if (my === turn) { note.textContent = ""; toast("The photo did not upload. Try again.", true); } }
  }
  pick.append(...photoButtons(got).filter(Boolean));
  const answer = box("Is it fixed?", "Take a new photo of the same spot, from the same side if you can.", [el("div", { class: "proof" }, r.img && picture(photoURL(r.img), "Before"), after), pick, note],
    [["Mark as resolved", true, "main"], ["Cancel", null]], () => img);
  const send = [...document.querySelectorAll("dialog[open] button[type=submit]")].pop();
  send.disabled = true;
  const done = await answer;
  turn++;
  if (!done && img) erase(img);
  if (url) URL.revokeObjectURL(url);
  return done;
}
