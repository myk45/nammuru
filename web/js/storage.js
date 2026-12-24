/* localStorage that never throws. Phones already hold data under these keys, so do not rename them:
   sk.key sk.old sk.name sk.new sk.save sk.view sk.hidden sk.blocked sk.read sk.reset sk.wipe */
export function get(key) { try { return localStorage.getItem("sk." + key); } catch (e) { return null; } }
export function set(key, value) { try { localStorage.setItem("sk." + key, value); } catch (e) { /* full or blocked: lasts for this visit only */ } }
export function drop(...keys) { for (const k of keys) try { localStorage.removeItem("sk." + k); } catch (e) { /* nothing stored */ } }
export function getJSON(key, fallback) { try { return JSON.parse(get(key)) ?? fallback; } catch (e) { return fallback; } }
export const setJSON = (key, value) => set(key, JSON.stringify(value));
