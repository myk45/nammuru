/* The screen for a whole ward: its score, pending issues and the places that need attention. */
import { btn, el, plural } from "./dom.js";
import { scoreBox, wardScore } from "./view-place.js";
import { kinds } from "./report.js";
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
    const age = r => { const d = Math.floor((Date.now() / 1000 - r.at) / 86400); return d < 1 ? "new" : `open ${plural(d, "day")}`; };
    const issue = r => {
      const p = places.find(r.place);
      return el("li", {}, btn(kinds(r), "", () => go.place(r)), el("div", { class: "sub" }, [p ? p.title : r.title || "Unnamed place", age(r), r.ticket ? "ticket raised" : "no ticket yet"].join(", ")));
    };
    return [
      el("h1", {}, `Ward ${w.no}, ${w.name}`),
      el("p", { class: "sub" }, `${w.corp} corporation, ${w.acn} constituency`),
      el("div", { class: "owner" + (s.score ? " taken" : "") }, el("div", {}, el("strong", {}, "Ward score"),
        el("p", { class: "sub" }, s.score ? `Average over ${plural(s.places.length, "place")} that people own or have reported on.` : "Nobody owns a place here yet. Own a road to start the score.")),
      s.score ? scoreBox(s.score) : el("div", { class: "score na", role: "img", "aria-label": "No score yet" }, el("b", {}, "NA"), el("em", {}, "No owners"))),
      el("ul", { class: "facts" }, fact(s.open, "pending"), fact(s.tickets, "with a ticket"), fact(s.resolved, "resolved"), fact(s.owned, "owned")),
      off.corporator_vacant && el("div", { class: "vacant" }, el("b", {}, "Corporator: seat vacant"), el("p", {}, `Ward ${w.no}, ${w.name} ${off.corporator_vacant.ward}`)),
      el("h2", {}, s.open ? `Pending issues (${s.open})` : "No pending issues"),
      s.open > 0 && el("ul", { class: "list pending" }, s.issues.slice(0, MOST).map(issue)),
      s.open > MOST && el("p", { class: "sub" }, `Showing the ${MOST} that have waited longest.`),
      s.places.length > 0 && el("h2", {}, "Places, worst first"),
      s.places.length > 0 && el("ul", { class: "list" }, s.places.slice(0, MOST).map(row))];
  }
  return { draw };
}
