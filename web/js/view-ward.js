/* The screen for a whole ward: its score and the places that need attention. */
import { btn, el, plural } from "./dom.js";
import { scoreBox, wardScore } from "./view-place.js";
import * as places from "./places.js";

const MOST = 20;
export function wardScreen(city, index, go) {
  async function draw() {
    const off = await places.officials(city), w = off.wards[index], s = wardScore(city, index);
    const fact = (n, label) => el("li", {}, el("b", {}, String(n)), el("span", {}, label));
    const row = x => {
      const p = places.find(x.id), title = p ? p.title : x.at.title || "Unnamed place";
      return el("li", {}, btn(title, "", () => go.place(x.at)), el("div", { class: "sub" }, `${x.score}/10, ` + (x.open ? plural(x.open, "open issue") : "no open issues")));
    };
    return [
      el("h1", {}, `Ward ${w.no}, ${w.name}`),
      el("p", { class: "sub" }, `${w.corp} corporation, ${w.acn} constituency`),
      el("div", { class: "owner" + (s.score ? " taken" : "") }, el("div", {}, el("strong", {}, s.score ? "Ward score" : "Not enough reports yet"),
        el("p", { class: "sub" }, s.score ? `Average over ${plural(s.places.length, "place")} that people own or have reported on.` : "Own a road or report a problem here to start the score.")), s.score && scoreBox(s.score)),
      el("ul", { class: "facts" }, fact(s.open, "open"), fact(s.tickets, "with a ticket"), fact(s.resolved, "resolved"), fact(s.owned, "owned")),
      s.places.length > 0 && el("h2", {}, "Places, worst first"),
      s.places.length > 0 && el("ul", { class: "list" }, s.places.slice(0, MOST).map(row))];
  }
  return { draw };
}
