/* Small helpers for building the page. All text goes through textContent,
   so relay and OpenStreetMap data can never become markup. */
import { BRIDGE } from "./config.js";

export const $ = id => document.getElementById(id);
export function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "on") for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (k === "class") n.className = v;
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}
export const btn = (label, cls, click) => el("button", { type: "button", class: "btn " + cls, on: { click } }, label);
export const ext = (href, text) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

let toastTimer;
export function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg; t.className = bad ? "bad" : ""; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
}
export function ago(t) {
  const s = Math.max(0, Date.now() / 1000 - t);
  if (s < 90) return "just now";
  if (s < 5400) return Math.round(s / 60) + " min ago";
  if (s < 129600) return Math.round(s / 3600) + " h ago";
  return new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/* ---------- question boxes ----------
   Our own, because the browser's says "The page at https://... says", which reads like an error. */
const DOUBLE_TAP = 300;
let calm = 0;                        // until then, ignore taps
// The second tap of a double tap must not hit whatever a box has just covered or uncovered.
document.addEventListener("click", e => { if (e.detail > 0 && Date.now() < calm) { e.stopPropagation(); e.preventDefault(); } }, true);

/* Resolves to a button's value, to result() for the button marked true when there are inputs, or to null when dismissed. */
export function box(title, text, inputs, buttons, result) {
  return new Promise(done => {
    let answer = null;
    const form = el("form", {}, el("h2", {}, title), text && el("p", {}, text), inputs,
      el("div", { class: "row" }, buttons.map(([label, value, cls]) => {
        const submits = inputs.length && value === true, b = btn(label, cls || "", () => { if (!submits) { answer = value; d.close(); } });
        if (submits) b.type = "submit";                // so the Enter key works too
        return b;
      })));
    const d = el("dialog", { "aria-label": title }, form);
    form.addEventListener("submit", e => { e.preventDefault(); answer = result(); d.close(); });
    d.addEventListener("click", e => { if (e.target === d) d.close(); });
    d.addEventListener("close", () => { calm = Date.now() + DOUBLE_TAP; d.remove(); done(answer); });
    document.body.append(d); d.showModal(); calm = Date.now() + DOUBLE_TAP;
  });
}
/* buttons: [label, value, class]. Resolves to the chosen value, or null when dismissed. */
export const ask = (title, text, buttons) => box(title, text, [], buttons);
export const sure = (title, text, yes) => ask(title, text, [[yes, true, "main"], ["Cancel", null]]);
/* fields: { label, value, optional, ...attributes }. Resolves to the typed texts in order, or null. */
export function askText(title, text, fields, yes) {
  const inputs = fields.map(({ label, value = "", optional = false, ...attrs }) => {
    const i = el("input", { class: "field", "aria-label": label, autocomplete: "off", required: !optional && !attrs.readonly, ...attrs });
    i.value = value;
    return i;
  });
  const shown = fields.length > 1 ? inputs.map((i, n) => el("label", {}, fields[n].label, i)) : inputs;
  return box(title, text, shown, [...(yes ? [[yes, true, "main"]] : []), [yes ? "Cancel" : "Close", null]], () => inputs.map(i => i.value.trim()));
}
export async function copy(text, done) {
  if (BRIDGE && BRIDGE.copy) { BRIDGE.copy(text); return toast(done); }
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch (e) { askText("Copy this", "Select the text and copy it.", [{ label: "Text to copy", readonly: true, value: text }]); }
}
/* Close the box on top, if any. */
export function closeBox() {
  const open = [...document.querySelectorAll("dialog[open]")].pop();
  if (open) open.close();
  return !!open;
}
