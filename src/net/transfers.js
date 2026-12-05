// E-transfers for the client: GET and POST /api/transfers (server/etransfer.js). Holds the open transfers and requests
// that name this player and the latest finished ones, refetches when the Presence socket says one changed (['t']) and
// syncs the ledger whenever one of them moved money. Notices for what changed since the last look go to the listeners
// as { name, text, code }.
import { XFER } from './protocol.js';
import { call } from './account.js';
import { sync } from './ledger.js';
import { money } from '../economy/format.js';

const MOVED = new Set(['done', 'paid', 'returned', 'accepting', 'paying']);
const nonce = () => (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 36);

/** The line a change to t shows the player, or null. */
function line(t) {
  const amt = money(t.c);
  if (!t.mine && t.state === 'pending') return t.kind === 'send' ? 'Sent you ' + amt : 'Requests ' + amt;
  if (!t.mine) return null;
  if (t.state === 'done') return 'Accepted ' + amt;
  if (t.state === 'paid') return 'Paid you ' + amt;
  if (t.why === 'declined') return t.kind === 'send' ? 'Declined ' + amt + ' · returned' : 'Declined your request';
  if (t.state === 'returned' && t.why === 'expired') return amt + ' returned · not accepted';
  return null;
}

export class Transfers {
  constructor({ social }) {
    this.open = [];
    this.history = [];
    this.verified = false;
    this.left = XFER.daySent;
    this.loaded = false;
    this.states = null;
    this.fns = { change: new Set(), note: new Set() };
    social.listen('transfers', () => this.refresh());
    social.listen('friends', () => { if (!this.loaded) this.refresh(); });
  }

  listen(type, fn) {
    this.fns[type].add(fn);
    return () => this.fns[type].delete(fn);
  }

  emit(type, v) {
    for (const fn of this.fns[type]) {
      try { fn(v); } catch (e) { console.error(e); }
    }
  }

  /** Open rows waiting on this player's answer. */
  get waiting() {
    return this.open.filter((t) => !t.mine && t.state === 'pending');
  }

  apply(d) {
    if (!d || !Array.isArray(d.open)) return;
    const was = this.states, now = new Map();
    let moved = false;
    for (const t of [...d.open, ...d.history]) {
      now.set(t.id, t.state);
      if (!was || was.get(t.id) === t.state) continue;
      if (MOVED.has(t.state)) moved = true;
      const text = line(t);
      if (text) this.emit('note', { name: t.name || 'Player', code: t.code, text });
    }
    this.states = now;
    Object.assign(this, { open: d.open, history: d.history, verified: d.verified, left: d.left, loaded: true });
    if (moved) sync();
    this.emit('change');
  }

  async refresh() {
    const r = await call('GET', XFER.path).catch(() => null);
    if (r?.ok) this.apply(r.data);
  }

  /** Posts one action, retried once with the same body after a network failure. Resolves with null or an error code. */
  async act(body) {
    let r = await call('POST', XFER.path, body).catch(() => null);
    if (!r) r = await call('POST', XFER.path, body).catch(() => null);
    if (!r?.ok) {
      this.refresh();
      return r?.data?.error || 'failed';
    }
    this.apply(r.data);
    sync();
    return null;
  }

  send(code, c, memo) {
    return this.act({ action: 'send', code, c, memo, nonce: nonce() });
  }

  ask(code, c, memo) {
    return this.act({ action: 'request', code, c, memo, nonce: nonce() });
  }

  /** 'accept', 'decline', 'pay' or 'cancel' on the row with this id. */
  answer(action, id) {
    return this.act({ action, id });
  }
}
