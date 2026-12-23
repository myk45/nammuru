/* Who I am: a key pair made on this device. There is no signup. */
import { BRIDGE, SITE } from "./config.js";
import * as storage from "./storage.js";

const N = window.NostrTools;
const KEY = /^[0-9a-f]{64}$/, KEEP = 5;
export const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const unhex = h => Uint8Array.from(h.match(/../g), b => parseInt(b, 16));

let secret;
export let me;                       // my public key; importers always see the current one
function use(key) { secret = key; me = N.getPublicKey(key); }
{
  const saved = storage.get("key") || "";
  if (KEY.test(saved)) use(unhex(saved));
  else { use(N.generateSecretKey()); storage.set("key", hex(secret)); storage.set("new", "1"); }
}

export const sign = template => N.finalizeEvent(template, secret);
export const seal = (peer, text) => N.nip44.encrypt(text, N.nip44.getConversationKey(secret, peer));
export const unseal = (peer, box) => N.nip44.decrypt(box, N.nip44.getConversationKey(secret, peer));
export const publicKey = key => N.getPublicKey(key);

/* Find a secret key in a pasted private link or bare key. */
export function readKey(text) {
  try {
    const d = N.nip19.decode((String(text).match(/nsec1[a-z0-9]+/) || [""])[0]);
    return d.type === "nsec" ? d.data : null;
  } catch (e) { return null; }
}
/* Incognito windows and cleared browsers forget the key, so it can travel in a private link. */
export const privateLink = () => (BRIDGE ? SITE : location.origin + location.pathname + location.search) + "#me=" + N.nip19.nsecEncode(secret);

/* Earlier accounts stay on the device, so opening someone else's link never destroys one. */
export const earlier = () => storage.getJSON("old", []).filter(h => typeof h === "string" && KEY.test(h)).map(unhex);
export function switchTo(key) {
  const old = [hex(secret), ...earlier().map(hex)].filter(h => h !== hex(key));
  storage.setJSON("old", [...new Set(old)].slice(0, KEEP));
  use(key);
  storage.set("key", hex(key));
  storage.drop("name", "new", "save");
}
