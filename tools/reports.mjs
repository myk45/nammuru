/* Turns reports of wrong contacts into GitHub issues. Pure rules, covered by tests/test.html; collect_reports.mjs does the work.
   Reports come from strangers: only contacts in our own data count, and their words are shown as code, so nothing in them runs, links or pings. */
export const MOST = { issues: 20, comments: 10, perPerson: 5 };      // for one run; the rest wait for the next
// Without < and >, nobody can forge the hidden marks below.
const code = s => "`" + (String(s).replace(/[`\r\n<>]+/g, " ").trim() || "not given") + "`";
const mark = r => `<!-- report:${r.id} -->`;

/* digits -> { name, role, phone } for everyone the app lists */
export function listed(off) {
  const all = new Map(), put = (role, x) => all.set(x.phone.slice(1), { role, name: x.name || "No name listed", phone: x.phone, email: x.email || "" });
  off.engineers.forEach(x => put("Division engineer", x)); (off.assistants || []).forEach(x => put("Ward engineer", x)); Object.values(off.mla).forEach(x => put("MLA", x));
  return all;
}
const entry = r => [`**${r.reason}** (seen from ward ${code(r.ward)})`, "",
  "| | Suggested, not checked |", "|---|---|", ...[["Name", r.name], ["Phone", r.phone], ["Email", r.email], ["Found at", r.found]].map(([k, v]) => `| ${k} | ${code(v.replace(/\|/g, "/"))} |`), "",
  `Sent ${new Date(r.at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC by ${code(r.by)}`, mark(r)].join("\n");

/* reports: opened and checked, each with id, by, at. issues: [{ number, open, text }], text being the body and all comments.
   Resolves to { create: [{ title, body }], comment: [{ number, body }] }. */
export function plan(reports, issues, people, test = false) {
  const known = issues.map(i => i.text).join("\n"), create = new Map(), comment = [], per = new Map(), pair = new Set(), said = new Map();
  for (const r of [...reports].sort((a, b) => a.at - b.at)) {
    const who = people.get(r.contact), key = `<!-- contact:${r.contact} -->`;
    if (!who || known.includes(mark(r))) continue;
    const open = issues.find(i => i.open && i.text.includes(key)), once = r.by + r.contact;
    if (pair.has(once) || (open && open.text.includes(`by ${code(r.by)}`))) continue;      // one voice per person per contact
    const n = (per.get(r.by) || 0) + 1;
    if (n > MOST.perPerson) continue;
    if (open || create.has(r.contact)) {
      const at = open ? open.number : r.contact, m = (said.get(at) || 0) + 1;
      if (m > MOST.comments) continue;
      said.set(at, m);
      if (open) comment.push({ number: open.number, body: entry(r) }); else create.get(r.contact).body += "\n\n---\n\n" + entry(r);
    } else {
      if (create.size >= MOST.issues) continue;
      create.set(r.contact, { title: `${test ? "[TEST] " : ""}Wrong contact: ${who.name} (${who.role})`, body: [
        `The app lists **${who.name}**, ${who.role}, as ${code(who.phone)}${who.email ? ` and ${code(who.email)}` : ""}.`, "",
        "**To fix it**", "1. Check the suggestion with an official source, or call the office's published number. Do not trust the suggestion on its own.",
        `2. Add a line for \`"${r.contact}"\` to [corrections.json](https://github.com/myk45/nammuru/edit/main/web/corrections.json), with \`checked\` and \`source\`. The README shows the format.`,
        "3. Close this issue.", "", key, "", entry(r)].join("\n") });
    }
    per.set(r.by, n); pair.add(once);
  }
  return { create: [...create.values()], comment };
}
