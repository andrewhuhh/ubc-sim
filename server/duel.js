// Coin flip duels between friends, run by the Presence object (server/presence.js), which already knows who is online
// and who is friends with whom. A challenge names a friend and a wager; the friend has DUEL.answer ms to accept. On
// accept the server picks the winner with crypto randomness, takes both stakes and pays the winner twice the wager
// through tableMove (server/econ.js), whose per-duel keys make every move apply once. A duel being settled is kept in
// storage, so after a restart the alarm finishes it: a stake that can't be taken refunds the other. No money moves
// before an accept, so a decline, a timeout or a disconnect refunds by never charging.
import { DUEL, NEWS } from '../src/net/protocol.js';
import { WALLET_MAX } from '../src/economy/actions.js';
import { tableMove, walletOf } from './econ.js';
import { announce, roundEvent } from './news.js';

const RETRY_MS = 2000;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const pairKey = (x, y) => (x < y ? x + '|' + y : y + '|' + x);

export class Duels {
  /** host: the Presence object ({ ctx, env, accts, all(account, message), load(account) }). */
  constructor(host) {
    this.host = host;
    this.list = new Map();
    this.cool = new Map();
    this.answer = Number(host.env.DUEL_ANSWER_MS) || DUEL.answer;
    this.reveal = Number(host.env.DUEL_REVEAL_MS) || DUEL.reveal;
    host.ctx.blockConcurrencyWhile(async () => {
      for (const d of (await host.ctx.storage.list({ prefix: 'duel:' })).values()) this.list.set(d.id, d);
    });
  }

  tell(id, m) {
    const a = this.host.accts.get(id);
    if (a?.conns.size) this.host.all(a, ['d', m]);
  }

  save(d) {
    const { busy, ...keep } = d;
    return this.host.ctx.storage.put('duel:' + d.id, keep);
  }

  async wake(at) {
    const cur = await this.host.ctx.storage.getAlarm();
    if (cur == null || cur > at) await this.host.ctx.storage.setAlarm(at);
  }

  /** A message from one of a's tabs: ['d', 'ask', code, cents] or ['d', 'yes' | 'no', id]. */
  message(a, m) {
    if (m[1] === 'ask') return this.ask(a, m[2], m[3]);
    if (m[1] === 'yes' || m[1] === 'no') return this.reply(a, m[2], m[1] === 'yes');
  }

  /** Why d's stakes can't be taken now ('funds' or 'cap'), or null. */
  async afford(d) {
    const [wa, wb] = await Promise.all([walletOf(this.host.env, d.a), walletOf(this.host.env, d.b)]);
    if (wa < d.c || wb < d.c) return 'funds';
    if (wa + d.c > WALLET_MAX || wb + d.c > WALLET_MAX) return 'cap';
    return null;
  }

  async ask(a, code, c) {
    const off = (why) => this.tell(a.id, { t: 'off', id: null, to: typeof code === 'string' ? code : null, why });
    if (typeof code !== 'string' || !Number.isSafeInteger(c) || c < DUEL.min || c > WALLET_MAX) return off('bad');
    const fid = [...(a.friends || [])].find(([, fc]) => fc === code)?.[0];
    if (!fid) return off('friends');
    const f = this.host.accts.get(fid);
    if (!f?.conns.size) return off('offline');
    if (!f.friends) await this.host.load(f);
    if (!f.friends.has(a.id)) return off('friends');
    const key = pairKey(a.id, fid), now = Date.now();
    for (const d of this.list.values()) if (d.key === key) return off('pending');
    if ((this.cool.get(key) ?? 0) > now) return off('cool');
    const d = { id: rid(), key, a: a.id, b: fid, ac: a.code, bc: f.code, c, stage: 'ask', until: now + this.answer };
    this.list.set(d.id, d);
    const why = await this.afford(d);
    if (why) {
      this.list.delete(d.id);
      return off(why);
    }
    if (this.list.get(d.id) !== d) return;
    await this.save(d);
    await this.wake(d.until);
    this.tell(d.a, { t: 'sent', id: d.id, to: d.bc, c, until: d.until });
    const name = (await this.host.env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(d.a).first('name').catch(() => null)) || null;
    this.tell(d.b, { t: 'ask', id: d.id, from: d.ac, name, c, until: d.until });
  }

  /** The challenged friend's answer. A second answer, a replay or anyone else's answer finds no open challenge and is ignored. */
  async reply(b, id, yes) {
    const d = this.list.get(id);
    if (!d || d.stage !== 'ask' || d.b !== b.id) return;
    if (!yes) return this.end(d, 'declined');
    d.stage = 'live';
    d.win = crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? d.a : d.b;
    await this.save(d);
    return this.settle(d);
  }

  /** Takes both stakes and pays the winner. Every move is keyed by the duel, so running it again never moves money twice. */
  async settle(d) {
    if (d.stage !== 'live' || d.busy) return;
    const env = this.host.env, k = 'duel:' + d.id;
    const later = () => this.wake(Date.now() + RETRY_MS);
    d.busy = true;
    try {
      const A = await tableMove(env, d.a, k + ':a', -d.c, 'flip');
      if (!A.ok) return A.err === 'funds' ? this.end(d, 'funds') : later();
      const B = await tableMove(env, d.b, k + ':b', -d.c, 'flip');
      if (!B.ok) {
        if (B.err !== 'funds') return later();
        const R = await tableMove(env, d.a, k + ':r', d.c, 'flip');
        return R.ok ? this.end(d, 'funds') : later();
      }
      const W = await tableMove(env, d.win, k + ':w', 2 * d.c, 'flip');
      if (!W.ok) return later();
      const lose = d.win === d.a ? d.b : d.a;
      const flip = { t: 'flip', id: d.id, a: d.ac, b: d.bc, c: d.c, win: d.win === d.a ? d.ac : d.bc, side: d.win === d.a ? 'heads' : 'tails' };
      await this.drop(d);
      this.tell(d.a, flip);
      this.tell(d.b, flip);
      const win = d.c > NEWS.minWin && { kind: 'flip', account: d.win, whoAccount: lose, net: d.c }, loss = roundEvent(lose, NEWS.games.flip, -d.c);
      const news = [[this.host.accts.get(d.win)?.room, win], [this.host.accts.get(lose)?.room, loss]].filter(([, e]) => e);
      if (news.length) this.host.ctx.waitUntil?.(new Promise((r) => setTimeout(r, this.reveal)).then(() => Promise.all(news.map(([room, e]) => announce(env, room, [e])))));
    } finally {
      d.busy = false;
    }
  }

  async drop(d) {
    this.list.delete(d.id);
    this.cool.set(d.key, Date.now() + DUEL.cool);
    await this.host.ctx.storage.delete('duel:' + d.id);
  }

  async end(d, why) {
    await this.drop(d);
    this.tell(d.a, { t: 'off', id: d.id, to: d.bc, why });
    this.tell(d.b, { t: 'off', id: d.id, to: d.ac, why });
  }

  /** An account's last tab closed: its open challenges end unflipped. */
  gone(id) {
    for (const d of [...this.list.values()]) if (d.stage === 'ask' && (d.a === id || d.b === id)) this.end(d, 'gone');
  }

  /** Ends challenges past their answer window and finishes duels a restart or a failed save left unsettled. */
  async alarm() {
    const now = Date.now();
    for (const d of (await this.host.ctx.storage.list({ prefix: 'duel:' })).values()) if (!this.list.has(d.id)) this.list.set(d.id, d);
    let next = Infinity;
    for (const d of [...this.list.values()]) {
      if (d.stage === 'ask' && d.until <= now) await this.end(d, 'timeout');
      else if (d.stage === 'ask') next = Math.min(next, d.until);
      else await this.settle(d);
    }
    if (next < Infinity) await this.wake(next);
  }
}
