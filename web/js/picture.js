/* A photo from the photo hosts. If one copy does not load, the next is tried; failed() is called when none does. */
import { photoURL } from "./core.js";
import { el } from "./dom.js";

export function picture(img, attrs = {}, failed = () => { /* the empty frame stays */ }) {
  let n = 0;
  return el("img", { ...attrs, src: photoURL(img), referrerpolicy: "no-referrer", on: { error: e => { if (++n < img.at.length) e.target.src = photoURL(img, n); else failed(); } } });
}
