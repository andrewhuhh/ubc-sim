// Marketplace reversal notes (server/marketreverse.js): GET /api/market/notes hands each note out once. Fetched once the
// Presence socket first reports friends (signed in) and whenever it says one is waiting (['!', { k: 'market' }]). A
// reversal moved money or an item, so a fetch with notes syncs the ledger, then each note goes to the listeners. A
// ['!', { k: 'ledger' }] says the server changed this account's economy on its own (a sale paid out, a listing returned)
// and syncs the ledger.
import { call } from './account.js';
import { sync } from './ledger.js';

export class MarketNotes {
  constructor({ social }) {
    this.fns = new Set();
    this.loaded = false;
    social.listen('notice', (n) => {
      if (n?.k === 'market') this.fetch();
      if (n?.k === 'ledger') sync();
    });
    social.listen('friends', () => {
      if (this.loaded) return;
      this.loaded = true;
      this.fetch();
    });
  }

  listen(fn) {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  async fetch() {
    const r = await call('GET', '/market/notes').catch(() => null);
    const notes = r?.ok && Array.isArray(r.data?.notes) ? r.data.notes : [];
    if (!notes.length) return;
    sync();
    for (const n of notes) {
      for (const fn of this.fns) {
        try { fn(n); } catch (e) { console.error(e); }
      }
    }
  }
}
