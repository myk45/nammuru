/* Fun mode, an experiment that is off until someone turns it on. Everything here is decoration:
   it never blocks a tap, never publishes anything, and stays still for people who ask for less motion. */
import { el } from "./dom.js";
import { badges, earned } from "./badges.js";
import { me } from "./account.js";
import { records } from "./store.js";
import * as storage from "./storage.js";

const asked = new URLSearchParams(location.search).get("fun");
if (asked === "1" || asked === "0") storage.set("fun", asked);
export const on = () => storage.get("fun") === "1";
export const set = yes => storage.set("fun", yes ? "1" : "0");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Our own drawings only; nothing a person typed goes in here. */
const svg = (w, h, inside, cls) => {
  const s = document.importNode(new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inside}</svg>`, "image/svg+xml").documentElement, true);
  s.setAttribute("class", cls);
  return s;
};

/* ---------- the place's mood ---------- */
const COAT = { road: "#4b5568", park: "#4c9a5f", playground: "#4c9a5f", lake: "#4a9cc7", "bus stop": "#c2574a" };
const eyes = '<g class="eyes"><circle cx="38" cy="42" r="3.600" fill="#14213d"/><circle cx="58" cy="42" r="3.600" fill="#14213d"/></g>';
const face = mouth => '<circle cx="38" cy="42" r="8" fill="#fff"/><circle cx="58" cy="42" r="8" fill="#fff"/>' + eyes + `<path d="${mouth}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;
const tree = x => `<path d="M${x} 72V56" stroke="#7a5230" stroke-width="4"/><circle cx="${x}" cy="48" r="10" fill="#3f9a57"/>`;
export function mood(kind, n) {
  const state = n >= 8 ? "happy" : n >= 5 ? "worried" : "hurt";
  const body = `<rect x="22" y="22" width="52" height="50" rx="14" fill="${COAT[kind] || COAT.road}"/>` + (kind === "road" ? '<path d="M48 66v5M48 25v5" stroke="#ffc914" stroke-width="3"/>' : "");
  const extra = { happy: tree(11) + tree(86) + '<g class="fly"><ellipse cx="74" cy="13" rx="5" ry="7" fill="#ff8a00"/><ellipse cx="83" cy="13" rx="5" ry="7" fill="#ffc914"/><path d="M78.500 8v11" stroke="#14213d" stroke-width="2"/></g>',
    worried: '<ellipse cx="80" cy="72" rx="15" ry="4" fill="#6fb1d6"/><path class="drop" d="M70 28q5 7 0 9-5-2 0-9z" fill="#6fb1d6"/>',
    hurt: '<g transform="rotate(-24 34 26)"><rect x="20" y="21" width="30" height="10" rx="5" fill="#f3d3ae"/><path d="M32 24v4M38 24v4" stroke="#b98a5a" stroke-width="2"/></g><path d="M66 72l5-9 5 6 5-8 6 11z" fill="#8b94a5"/>' }[state];
  return svg(96, 78, '<ellipse cx="48" cy="74" rx="42" ry="4" fill="#14213d" opacity=".12"/>' + `<g class="body">${body}${face({ happy: "M38 55q10 10 20 0", worried: "M40 58h16", hurt: "M39 61q9-9 18 0" }[state])}</g>` + extra, "mood " + state);
}

/* ---------- short scenes ---------- */
const land = '<rect width="320" height="180" fill="#dff1fb"/><circle cx="272" cy="36" r="15" fill="#ffc914"/><path d="M0 104q60-34 120 0t120 0 80-8v24H0z" fill="#a9d8b0"/><rect y="112" width="320" height="50" fill="#4b5568"/><path d="M0 137h320" stroke="#fff" stroke-width="3" stroke-dasharray="20 14"/><rect y="162" width="320" height="18" fill="#8cc59a"/><path d="M0 114h320" stroke="#14213d" stroke-width="6"/><path d="M0 114h320" stroke="#ffc914" stroke-width="6" stroke-dasharray="18 18"/>';
const hole = '<g class="hole"><ellipse cx="168" cy="146" rx="28" ry="8" fill="#2b3345"/><ellipse cx="170" cy="148" rx="20" ry="5" fill="#161c2b"/></g>';
const wheel = (x, r = 9) => `<circle cx="${x}" cy="0" r="${r}" fill="#14213d"/><circle cx="${x}" cy="0" r="${r * 0.4}" fill="#cfd6e2"/>`;
const auto = '<g class="auto"><g class="hop"><g transform="translate(0 146)"><path d="M-36-8v-26q2-14 18-15h22q10 1 15 15l5 14v12z" fill="#2f9e55"/><path d="M-38-32q2-19 20-20h24q12 1 17 18l-61 2z" fill="#ffc914"/><path d="M6-46q8 3 12 16H6z" fill="#dff1fb"/><rect x="-28" y="-32" width="24" height="18" rx="3" fill="#1d6b39"/><circle cx="23" cy="-13" r="3" fill="#fff3b0"/>' + wheel(-22) + wheel(16) + "</g></g></g>";
const roller = '<g class="roller"><g transform="translate(0 136)"><rect x="-46" y="-34" width="52" height="28" rx="5" fill="#ff8a00"/><path d="M-40-34v-24h30v24" fill="none" stroke="#14213d" stroke-width="4"/><path d="M-46-59h42" stroke="#14213d" stroke-width="6" stroke-linecap="round"/><path d="M4-14h22" stroke="#14213d" stroke-width="6"/>' + wheel(-32, 14) + '<g><circle cx="28" cy="-3" r="17" fill="#8b94a5"/><circle cx="28" cy="-3" r="6" fill="#4b5568"/></g></g></g>';
const petals = Array.from({ length: 18 }, (_, i) => `<g class="petal p${i % 6}"><circle cx="${10 + i * 17.600}" cy="-8" r="${4 + i % 3}" fill="${["#ff8a00", "#ffc914", "#f4511e"][i % 3]}"/></g>`).join("");
const rays = Array.from({ length: 12 }, (_, i) => `<path d="M160 14v18" stroke="#ffc914" stroke-width="5" stroke-linecap="round" transform="rotate(${i * 30} 160 88)"/>`).join("");
const SCENES = {
  report: { ms: 2000, art: land + hole + auto },
  ticket: { ms: 1700, art: '<rect width="320" height="180" fill="#fff4d6"/><g transform="rotate(-3 160 90)"><rect x="92" y="18" width="136" height="146" rx="6" fill="#fff" stroke="#dfe3ea" stroke-width="2"/><path d="M108 42h104M108 58h84M108 74h96M108 142h60" stroke="#c5ccd8" stroke-width="5" stroke-linecap="round"/></g>'
    + '<g class="ink"><g transform="rotate(-12 164 106)"><rect x="98" y="86" width="132" height="40" rx="6" fill="none" stroke="#b3261e" stroke-width="5"/><text x="164" y="113" text-anchor="middle" font-size="18" font-weight="800" fill="#b3261e" font-family="system-ui,sans-serif">TICKET RAISED</text></g></g>'
    + '<g class="stamp"><rect x="118" y="74" width="92" height="18" rx="4" fill="#7a5230"/><path d="M150 74q4-20-4-32 0-16 18-16t18 16q-8 12-4 32z" fill="#a5713f"/></g>' },
  fixed: { ms: 3200, art: land + hole + '<g class="patch"><ellipse cx="168" cy="146" rx="32" ry="9" fill="#3d4659"/></g>' + roller + petals },
  award: { ms: 2600, art: '<rect width="320" height="180" fill="#14213d"/><g class="rays">' + rays + '</g><g class="medal"><circle cx="160" cy="88" r="46" fill="#ffc914"/><circle cx="160" cy="88" r="38" fill="#fff4d6"/></g>' } };
const queue = [];
let playing = false;
/* text: shown under the picture. pic: a badge to put on the medal. */
export function play(kind, text, pic) {
  if (!on() || still()) return;
  queue.push([kind, text, pic]); next();
}
function next() {
  if (playing || !queue.length) return;
  playing = true;
  const [kind, text, pic] = queue.shift(), s = SCENES[kind], card = el("div", { class: "scene " + kind, "aria-hidden": "true" }, svg(320, 180, s.art, ""), text && el("b", {}, text));
  if (pic) card.append(picture(pic));
  document.body.append(card);
  setTimeout(() => { card.remove(); playing = false; next(); }, s.ms);
}
/* Paints a kerb along what was just claimed. lines: its shape on the screen. */
export function kerb(lines) {
  if (!on() || still()) return;
  const d = lines.filter(l => l.length > 1).map(l => "M" + l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")).join(""), [x, y] = lines[0][0];
  const art = d ? `<mask id="sweep" maskUnits="userSpaceOnUse" x="0" y="0" width="${innerWidth}" height="${innerHeight}"><path class="sweep" pathLength="100" d="${d}" fill="none" stroke="#fff" stroke-width="24"/></mask>`
      + `<g mask="url(#sweep)" fill="none" stroke-linejoin="round"><path d="${d}" stroke="#fff" stroke-width="24"/><path d="${d}" stroke="#14213d" stroke-width="16"/><path d="${d}" stroke="#ffc914" stroke-width="16" stroke-dasharray="16 16"/></g>`
    : `<circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="26" fill="none" stroke="#ffc914" stroke-width="8"/>`;
  const layer = svg(innerWidth, innerHeight, art, "kerb");
  document.body.append(layer); setTimeout(() => layer.remove(), 1900);
}

/* ---------- badges ---------- */
const PICTURE = {
  coffee: '<path d="M18 26h24l-3 26H21z" fill="#c9d1de"/><path d="M20 32h20l-1 6H21z" fill="#7a4a24"/><path d="M12 52h36v5H12z" fill="#aab4c4"/><path d="M25 20q-4-5 0-10M35 20q-4-5 0-10" stroke="#8b94a5" stroke-width="3" fill="none" stroke-linecap="round"/>',
  pothole: '<ellipse cx="30" cy="45" rx="22" ry="8" fill="#2b3345"/><path d="M42 8 24 36" stroke="#a5713f" stroke-width="5" stroke-linecap="round"/><path d="M18 30l12 8-6 9-12-8z" fill="#8b94a5"/>',
  silk: '<rect x="22" y="8" width="16" height="38" rx="5" fill="#14213d"/><circle cx="30" cy="16" r="5" fill="#e5483d"/><circle cx="30" cy="27" r="5" fill="#ffc914"/><circle cx="30" cy="38" r="5" fill="#59667d"/><path d="M30 46v10" stroke="#14213d" stroke-width="5"/>',
  monsoon: '<path d="M8 32q2-20 22-20t22 20z" fill="#2f6fed"/><path d="M30 12v34q0 7 7 7" stroke="#14213d" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M12 42v7M20 46v7M46 42v7" stroke="#6fb1d6" stroke-width="4" stroke-linecap="round"/>' };
const picture = id => svg(60, 62, PICTURE[id], "pic");
const list = () => badges(records, me);
/* Runs something I do, then celebrates any badge it earned. */
export function badgeWatch() {
  const before = new Set(earned(list()).map(b => b.id));
  return () => earned(list()).filter(b => !before.has(b.id)).forEach(b => play("award", b.name, b.id));
}
export const shelf = () => el("ul", { class: "badges" }, list().map(b => {
  const got = b.have >= b.need;
  return el("li", { class: got ? "got" : "" }, picture(b.id), el("b", {}, b.name), el("span", { class: "sub" }, got ? "Earned" : b.what + (b.need > 1 ? ` (${b.have} of ${b.need})` : "")));
}));
