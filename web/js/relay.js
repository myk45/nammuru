/* One connection to one relay, and reading a relay's history to the end. No app state here. */
const N = window.NostrTools;
const PAGE = 500;                    // the most our relays return for one request
const FULL_ENOUGH = 100;             // a page this long may have been cut off, so ask for more
const MAX_PAGES = 40;
const PAGE_TIMEOUT = 8000;

/* Relays cut answers to the newest few hundred records. Walk back until there are none left, or busy
   areas would lose their oldest claims. `seen` maps the ids of verified events to their times; anything
   in it is skipped without checking the signature again. True if the whole history was read. */
export async function readAll(relay, filter, seen, take) {
  let until = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await readPage(relay, until === null ? filter : { ...filter, until }, seen, take);
    if (!page.ok) return false;
    if (page.count < FULL_ENOUGH) return true;
    until = until !== null && page.oldest >= until ? until - 1 : page.oldest;
  }
  return true;
}
function readPage(relay, filter, seen, take) {
  return new Promise(done => {
    let count = 0, oldest = Infinity, over = false, sub = null;
    const started = Date.now();
    const note = at => { count++; oldest = Math.min(oldest, at); };
    const end = ok => { if (over) return; over = true; if (sub) sub.close(); done({ ok, count, oldest }); };
    sub = relay.subscribe([{ ...filter, limit: PAGE }], {
      eoseTimeout: PAGE_TIMEOUT,
      alreadyHaveEvent: id => { const at = seen.get(id); if (at === undefined) return false; note(at); return true; },
      onevent: ev => { note(ev.created_at); take(ev); },
      oneose: () => end(Date.now() - started < PAGE_TIMEOUT),   // the library also calls this when it gives up waiting
      onclose: () => end(false) });
  });
}

/* A relay connection that is replaced whenever it fails, more slowly each time. */
export class Link {
  static FIRST_WAIT = 3000; static LONGEST_WAIT = 60000; static LINGER = 15000;
  constructor(url, onOpen) { this.url = url; this.onOpen = onOpen; this.wait = Link.FIRST_WAIT; this.open(); }
  open() {
    const relay = this.relay = new N.Relay(this.url);
    this.opened = Date.now();
    this.ready = relay.connect().then(() => { if (this.relay === relay) { this.wait = Link.FIRST_WAIT; this.onOpen(this); } return relay; });
    this.ready.catch(() => { /* check() tries again */ });
  }
  /* The old connection closes later, because a save may still be using it. */
  restart() {
    const old = this.relay;
    setTimeout(() => { try { old.close(); } catch (e) { /* already gone */ } }, Link.LINGER);
    this.open();
  }
  check() {
    if (this.relay.connected || Date.now() - this.opened < this.wait) return;
    this.wait = Math.min(this.wait * 2, Link.LONGEST_WAIT);
    this.restart();
  }
  async publish(ev) { return (await this.ready).publish(ev); }
}
