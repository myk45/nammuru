/* The panel that shows one screen at a time. A screen is { draw, update?, closed? }:
   draw() returns its nodes (or a promise of them); update() replaces draw for later changes. */
import { $, closeBox } from "./dom.js";

let current = null, turn = 0, stale = false, opener = null;
const body = $("body"), panel = $("sheet");
const typing = () => { const a = document.activeElement; return !!a && panel.contains(a) && /TEXTAREA|INPUT/.test(a.tagName); };

/* Redrawing replaces the buttons, so find the one that had focus by its label and position. */
const FOCUSABLE = "a[href],button,input,textarea";
const labelOf = n => n.getAttribute("aria-label") || n.textContent;
function rememberFocus() {
  const a = document.activeElement;
  if (!a || !body.contains(a) || !a.matches(FOCUSABLE)) return () => {};
  const alike = () => [...body.querySelectorAll(FOCUSABLE)].filter(n => labelOf(n) === labelOf(a)), at = alike().indexOf(a);
  return () => { const n = alike()[at]; if (n) n.focus({ preventScroll: true }); };
}
async function draw() {
  const screen = current, my = ++turn, nodes = await screen.draw();
  if (my !== turn || screen !== current) return false;     // something newer took over
  const y = panel.scrollTop, refocus = rememberFocus();
  body.replaceChildren(...nodes.flat().filter(Boolean));
  panel.hidden = false; panel.scrollTop = y;
  refocus();
  return true;
}
export async function open(screen) {
  if (panel.hidden) opener = document.activeElement;
  if (current && current !== screen && current.closed) current.closed();
  current = screen; stale = false;
  if (!await draw()) return;
  panel.scrollTop = 0;
  const h = body.querySelector("h1");
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
/* New data arrived. It must not wipe what someone is typing. */
export function refresh() {
  if (!current) return;
  if (current.update) return current.update();
  if (typing()) { stale = true; return; }
  draw();
}
body.addEventListener("focusout", () => setTimeout(() => { if (stale && !typing()) { stale = false; refresh(); } }, 200));
export const redraw = () => current && draw();
export const showing = screen => current === screen;

/* Close the top box, else the panel. False if there was nothing to close, for Android's back button. */
export function close() {
  if (closeBox()) return true;
  if (panel.hidden) return false;
  const was = current;
  current = null; turn++; panel.hidden = true; body.replaceChildren();
  if (was && was.closed) was.closed();
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  return true;
}
$("close").onclick = close;
