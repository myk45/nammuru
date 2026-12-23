/* Making sure we know who is acting before anything is published, and moving accounts between devices. */
import { autoName } from "./core.js";
import { BRIDGE } from "./config.js";
import { me, privateLink, publicKey, readKey, switchTo } from "./account.js";
import { ask, askText, copy, toast } from "./dom.js";
import { changed, displayName, myName, records } from "./store.js";
import { ClockError, followMe } from "./net.js";
import * as storage from "./storage.js";

const WAIT = 5000;
export const copyLink = () => copy(privateLink(), "Private link copied. Keep it to yourself.");

export async function become(key) {
  switchTo(key);
  // Fetch this person's records first, so the next action carries the right name.
  await Promise.race([followMe(), new Promise(ok => setTimeout(ok, WAIT))]);
  changed();
  toast(`Welcome back, ${myName()}.`);
}
export async function enterKey() {
  const got = await askText("Use my account", "Paste your private link or key.", [{ label: "Private link or key", placeholder: "Private link or nsec1…" }], "Continue");
  if (!got) return false;
  const key = readKey(got[0]);
  if (!key) { toast("That is not a valid link or key.", true); return false; }
  await become(key);
  return true;
}
/* A website cannot tell that an incognito window is the same device, so a new browser asks before starting over. */
async function known() {
  if (!storage.get("new")) return true;
  const a = await ask("Have you used Streetkeeper before?", "This device does not know you yet. That is normal in incognito, or after clearing data.",
    [["I'm new here", "new", "main"], ["Use my account", "old"], ["Cancel", null]]);
  if (a === "old") return enterKey();
  if (a !== "new") return false;
  storage.drop("new"); storage.set("save", "1");
  return true;
}
/* Run something that publishes. Reports failures itself; true if it went through. */
export async function gated(f) {
  try {
    if (!await known()) return false;
    await f();
  } catch (e) {
    toast(e instanceof ClockError ? "Could not save. Check that this device's date and time are right." : "Could not save. Check your connection and try again.", true);
    return false;
  }
  offerLink();
  return true;
}
async function offerLink() {
  if (BRIDGE || !storage.get("save") || ![...records.values()].some(r => r.by === me)) return;
  storage.drop("save");
  if (await ask("Save your private link", "It brings you back to this account in incognito or on another phone. Bookmark it or keep it in your notes. Anyone who has it can act as you.",
    [["Copy my link", true, "main"], ["Not now", null]])) copyLink();
}

/* Opened with #me=nsec... Someone could send you their own link, so say whose account it is. */
export async function openLink(hash) {
  const key = readKey(hash);
  if (!key) return toast("That private link is not complete.", true);
  const them = publicKey(key);
  if (them === me) return toast(`Welcome back, ${myName()}.`);
  if (await ask(`Continue as ${autoName(them)}?`, `Only continue if this is your own link. Whoever sent it can also use that account. You are now ${displayName(me, myName())}, and can switch back in My places.`,
    [["Continue", true, "main"], ["Cancel", null]])) await become(key);
}
