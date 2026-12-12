// Player listings for the client: GET and POST /api/market (server/market.js). Holds the open listings and this
// player's own, and syncs the ledger after anything that moved money or items, including a sale or return the server
// settled on its own (one of your rows newly sold, paid or returned). `on` is null until the first answer,
// then whether the market is open (the server answers 404 while MARKET_OPEN is off).
import { LISTINGS } from './protocol.js';
import { call } from './account.js';
import { sync } from './ledger.js';

const MOVED = new Set(['sold', 'paid', 'returned']);
const nonce = () => (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 36);

export class Market {
  constructor() {
    this.on = null;
    this.open = [];
    this.mine = [];
    this.bought = [];
    this.max = LISTINGS.open;
    this.fns = new Set();
    this.states = new Map();
  }

  listen(fn) {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  apply(d) {
    if (!d || !Array.isArray(d.open)) return;
    const mine = d.mine || [], moved = mine.some((r) => MOVED.has(r.state) && this.states.get(r.id) !== r.state);
    this.states = new Map(mine.map((r) => [r.id, r.state]));
    Object.assign(this, { on: true, open: d.open, mine, bought: d.bought || [], max: d.max || LISTINGS.open });
    if (moved) sync();
    for (const fn of this.fns) {
      try { fn(); } catch (e) { console.error(e); }
    }
  }

  async refresh() {
    const r = await call('GET', LISTINGS.path).catch(() => null);
    if (r?.status === 404) {
      this.on = false;
      for (const fn of this.fns) fn();
    } else if (r?.ok) this.apply(r.data);
  }

  /** Posts one action, retried once with the same body after a network failure. Resolves with null or { error, ...extra }. */
  async act(body) {
    let r = await call('POST', LISTINGS.path, body).catch(() => null);
    if (!r) r = await call('POST', LISTINGS.path, body).catch(() => null);
    if (!r?.ok) {
      this.refresh();
      return r?.data?.error ? r.data : { error: 'failed' };
    }
    this.apply(r.data);
    sync();
    return null;
  }

  /** Lists `what` ({ u } a backpack uid, { decor } a packed piece's index, { piece } a closet piece's instance id) at c cents. */
  list(what, c) {
    return this.act({ action: 'list', ...what, c, nonce: nonce() });
  }

  buy(row) {
    return this.act({ action: 'buy', id: row.id, c: row.c, nonce: nonce() });
  }

  delist(id) {
    return this.act({ action: 'delist', id });
  }

  claim(id) {
    return this.act({ action: 'claim', id });
  }

  /** Reports a print you bought ({ reason, note }, REPORT.reasons). Resolves with null or { error }. */
  async report(id, { reason, note }) {
    const r = await call('POST', LISTINGS.path + '/report', { id, reason, note }).catch(() => null);
    return r?.ok ? null : r?.data?.error ? r.data : { error: 'failed' };
  }
}
