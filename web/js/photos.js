/* Photos on free public Blossom hosts. A file's address is its SHA-256. */
import { HOSTS, PHOTO_SCHEME } from "./core.js";
import { hex, me, sign } from "./account.js";
import { records } from "./store.js";

const LONGEST_SIDE = 1280, QUALITY = 0.72, COPIES = 2, WAIT = 20000, TOKEN_LIFE = 600;
/* A signed permission for one action on one file, valid for ten minutes. */
function token(verb, sha) {
  const now = Math.floor(Date.now() / 1000);
  const ev = sign({ kind: 24242, created_at: now - 5, content: verb + " photo", tags: [["t", verb], ["x", sha], ["expiration", String(now + TOKEN_LIFE)]] });
  return "Nostr " + btoa(JSON.stringify(ev));
}
/* Redrawing on a canvas shrinks the photo and drops its GPS and camera metadata. */
export async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = u; await i.decode();
    const k = Math.min(1, LONGEST_SIDE / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("encode")), "image/jpeg", QUALITY));
  } finally { URL.revokeObjectURL(u); }
}
/* Keep two copies, trying hosts in order until two accept. One is enough to go on. */
export async function upload(blob) {
  const sha = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))), at = [], queue = [...HOSTS];
  const worker = async () => {
    while (queue.length && at.length < COPIES) {
      const h = queue.shift();
      try {
        const r = await fetch(`${PHOTO_SCHEME}${h}/upload`, { method: "PUT", body: blob, headers: { Authorization: token("upload", sha), "Content-Type": "image/jpeg" }, signal: AbortSignal.timeout(WAIT) });
        // Some hosts recompress; a changed file has another address, so it is no use as a copy.
        if (r.ok && (await r.json()).sha256 === sha) { at.push(h); return; }
      } catch (e) { /* try the next host */ }
    }
  };
  await Promise.all(Array.from({ length: COPIES }, worker));
  if (!at.length) throw new Error("no host");
  return { sha, at };
}
/* Delete my photo, unless one of my live reports other than `except` still shows it. */
export function erase(img, except) {
  const used = [...records.values()].some(r => r.by === me && (r.type === "update" || r.type === "fixed") && r.id !== except && r.img && r.img.sha === img.sha);
  if (used) return Promise.resolve();
  return Promise.allSettled(img.at.map(h => fetch(`${PHOTO_SCHEME}${h}/${img.sha}`, { method: "DELETE", headers: { Authorization: token("delete", img.sha) } })));
}
export const base64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(blob); });
