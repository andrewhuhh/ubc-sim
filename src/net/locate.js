// Staff tracking (server/staff.js adminLocate, STAFF.can locate: mods and admins): one player at a time, friend or not.
// It asks POST /api/admin/locate every STAFF.locate.poll (the first ask is the logged start) and keeps where they are
// in `target`, which ui/friendmarks.js draws like a tracked friend. The server checks the role on every ask, so it
// ends at the first 403 (role removed) or 404 (gone offline or unknown) and tells its listeners why.
import { STAFF } from './protocol.js';
import { account, call, onAccount } from './account.js';

export class StaffTrack {
  constructor() {
    this.target = null;
    this.timer = 0;
    this.gen = 0;
    this.fns = new Set();
    onAccount(() => { if (this.target && !STAFF.can[account.role]?.locate) this.stop('forbidden'); });
  }

  /** Listens for the end of tracking: fn(why, name), why 'forbidden', 'offline' or null when you stopped it. */
  listen(fn) {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  tracking(code) {
    return !!code && this.target?.code === code;
  }

  /** Starts tracking `code`: resolves { ok, room } or { error } from the first ask. */
  async start(code, name) {
    this.stop(null, true);
    const n = ++this.gen;
    const r = await this.ask(code, true);
    if (n !== this.gen) return { error: 'stale' };
    if (!r.ok) return { error: r.error };
    this.target = { ...r.data, name: r.data.name || name || 'Player' };
    this.timer = setInterval(() => this.poll(n), STAFF.locate.poll);
    return { ok: true, room: r.data.room };
  }

  /** Stops tracking; `why` goes to the listeners. */
  stop(why = null, quiet = false) {
    const t = this.target;
    this.gen++;
    clearInterval(this.timer);
    this.timer = 0;
    this.target = null;
    if (t && !quiet) for (const fn of this.fns) fn(why, t.name);
  }

  async ask(code, start) {
    const r = await call('POST', '/admin/locate', { code, ...(start ? { start: true } : {}) }).catch(() => null);
    if (r?.ok) return { ok: true, data: r.data };
    return { ok: false, error: r && r.status < 500 ? r.data?.error || 'forbidden' : 'network' };
  }

  async poll(n) {
    const code = this.target?.code;
    if (!code) return;
    const r = await this.ask(code, false);
    if (n !== this.gen || !this.target) return;
    if (r.ok) Object.assign(this.target, r.data, { name: r.data.name || this.target.name });
    else if (r.error !== 'network') this.stop(r.error === 'offline' || r.error === 'not_found' ? 'offline' : 'forbidden');
  }
}

export const staffTrack = new StaffTrack();
