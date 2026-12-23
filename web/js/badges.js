/* Pure rules for badges, worked out from my own records, so there is nothing to store and nothing is published. */
const DAY = 86400, PATIENCE = 30;
/* [{ id, name, what, have, need }] in a fixed order. */
export function badges(records, me) {
  const all = [...records.values()], mine = all.filter(r => r.by === me), byId = new Map(all.filter(r => r.type === "update").map(r => [r.id, r]));
  const fixed = new Map(mine.filter(r => r.type === "fixed" && byId.has(r.ref)).map(r => [r.ref, byId.get(r.ref)]));
  const fixedKind = kind => [...fixed.values()].filter(r => r.issues.includes(kind)).length;
  const waited = Math.max(0, ...mine.filter(r => r.type === "step" && r.how && byId.has(r.ref)).map(r => Math.floor((r.when - byId.get(r.ref).at) / DAY)));
  const b = (id, name, what, have, need) => ({ id, name, what, have: Math.min(have, need), need });
  return [
    b("coffee", "First Filter Coffee", "Own your first place", mine.filter(r => r.type === "own" || r.type === "release").length, 1),
    b("pothole", "Pothole Slayer", "Get 5 potholes fixed", fixedKind("Pothole"), 5),
    b("silk", "Silk Board Patience", "Still following up after 30 days", waited, PATIENCE),
    b("monsoon", "Monsoon Warrior", "Get waterlogging fixed", fixedKind("Waterlogging"), 1)];
}
export const earned = list => list.filter(b => b.have >= b.need);
