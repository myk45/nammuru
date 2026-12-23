/* The history of one issue, as events in order and as plain text to send. Pure apart from the local time zone. */
import { photoURL } from "./core.js";

const DAY = 86400;
export const day = t => new Date(t * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const kinds = r => r.issues.join(", ") || "Other";
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
/* r: an issue from core.issues(). Returns [{ at, what, text, by, step }], oldest first.
   name: turns a record into its author's name. */
export function events(r, name) {
  const e = (x, at, what, text = "", more = {}) => ({ at, what, text, by: name(x), ...more });
  const out = [e(r, r.at, "Reported: " + kinds(r), r.text)];
  if (r.ticket) out.push(e(r.ticket, r.ticket.since, "Ticket raised" + (r.ticket.no ? ": " + r.ticket.no : "")));
  for (const s of r.steps) out.push(e(s, s.when, [s.how + (s.who ? " " + s.who : ""), s.result].filter(Boolean).join(": "), s.text, { step: s, late: s.at - s.when > DAY ? s.at : 0 }));
  if (r.fix) out.push(e(r.fix, r.fix.at, "Marked as resolved"));
  return out.map((x, i) => [x, i]).sort(([a, i], [b, j]) => a.at - b.at || i - j).map(([x]) => x);
}
export function status(r, now) {
  const days = Math.max(0, Math.floor(((r.fix ? r.fix.at : now) - r.at) / DAY)), tried = r.steps.filter(s => s.how !== "Note"), silent = tried.filter(s => s.result === "No answer").length;
  const age = days ? (r.fix ? "Resolved after " : "Open for ") + count(days, "day") : r.fix ? "Resolved within a day" : "Reported within the last day";
  return age + "." + (tried.length ? ` ${count(tried.length, "contact")} logged` + (silent ? `, ${silent} with no answer.` : ".") : " No contacts logged yet.");
}
export const NOTICE = "Entries are added by citizens. The city has not checked them.";
export function asText(r, { title, where, link, now, name }) {
  const line = x => `- ${day(x.at)}: ${x.what}${x.late ? ` (added ${day(x.late)})` : ""}. By ${x.by}.${x.text ? "\n  " + x.text.replace(/\n+/g, "\n  ") : ""}`;
  return [`Issue report: ${kinds(r)}`, [title, where].filter(Boolean).join(", "), status(r, now), "", "History", ...events(r, name).map(line), "",
    r.img && "Photo: " + photoURL(r.img), `Location: https://www.google.com/maps?q=${r.lat.toFixed(5)},${r.lon.toFixed(5)}`, "Follow it: " + link, "",
    `Report made on ${day(now)} with Streetkeeper. ${NOTICE}`].filter(l => l !== null && l !== false && l !== undefined).join("\n");
}
