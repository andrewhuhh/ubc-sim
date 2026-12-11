// Parties, run by the Region (server/region.js): a few players of one room who see each other in a compact HUD and
// talk in party chat and a group call, and ping places for each other. The region owns every party: members are kept by account (any of their tabs in the room
// counts), the roster is stored so it survives the object sleeping, and nothing a party says is ever stored. Every message to a client is a region event [0, ['e', 'party', m]].
//
// From a client, ['e', 'party', [op, ...]]: ['invite', code] (leader, or anyone not yet in a party), ['yes', code] or
// ['no', code] answering code's invite, ['leave'], ['kick', code] (leader), ['say', text], ['call', 1 | 0, sfu] and
// ['sig', tid, signal] (WebRTC between two tabs seated in the party call), ['sfu', ...] (server/sfu.js, for a seat taken
// with sfu while the calls' SFU is on) and ['ping', x, y, z, type].
//
// To a client: { t: 'state', id, lead, members: [[code, name, on]], call: [[code, tid]], you } (id null when not in a
// party; you is the receiving tab's tid; a seat on the SFU is [code, tid, 1]), { t: 'invite', from: [code, name], n } and { t: 'drop', from } when it lapses, { t: 'note', why, code? }
// ('sent', 'busy', 'full', 'gone', 'declined', 'kicked', 'muted'), { t: 'say', from: [code, name], text } and
// { t: 'sig', from: tid, s }, { t: 'sfu', ... } (server/sfu.js) and { t: 'ping', from: code, p: [x, y, z], k: type }.
import { PARTY, CHAT, cleanCode, safeText, staffCan } from '../src/net/protocol.js';
import { hasSlur, replaced, maskProfanity } from '../src/net/chatfilter.js';
import { staffChatAlert } from './alerts.js';
import { sillyLine } from '../src/net/silly.js';
import { chatOffence } from './offences.js';
import { verdictOf } from './chatlog.js';
import { SfuLinks, sfuMode } from './sfu.js';
import { presence } from './social.js';
import { serverMilestone } from './funnel.js';

const KEY = 'parties';
const SFU_KEY = 'sfu:';
const SIG_MAX = 3500;
const BOUND = 1e5;
const CHAT_BURST = CHAT.burst + 1;
const CHAT_MS = 1000 / (CHAT.rate * CHAT.slack);
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Draws one token from a bucket of burst refilling one per ms. */
function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}

export class Parties {
  /** host: the Region ({ ctx, env, conns, text(c, m) }). */
  constructor(host) {
    this.host = host;
    this.list = new Map();
    this.of = new Map();
    this.invites = new Map();
    this.grace = Number(host.env.PARTY_GRACE_MS) || PARTY.grace;
    this.asking = new Set();
    this.sfu = sfuMode(host.env) ? new SfuLinks(host.env, { send: (ep, m) => this.post(ep.owner, m), group: (ep) => this.seated(ep.owner), tag: (ep) => ep.owner.code, keep: (ep) => this.keep(ep) }) : null;
    host.ctx.blockConcurrencyWhile(async () => {
      const now = Date.now();
      for (const p of (await host.ctx.storage.get(KEY)) ?? []) {
        p.call = new Map(p.call ?? []);
        for (const m of p.members) {
          if (!m.off && !this.tabs(m.account).length) m.off = now;
          this.of.set(m.account, p);
        }
        this.list.set(p.id, p);
      }
      await this.woke();
    });
  }

  save() {
    const rows = [...this.list.values()].map((p) => ({ ...p, call: [...p.call] }));
    return this.host.ctx.storage.put(KEY, rows).catch((err) => console.error('parties', err));
  }

  tabs(account) {
    const out = [];
    for (const c of this.host.conns.values()) if (c.account === account && c.hello) out.push(c);
    return out;
  }

  byCode(code) {
    for (const c of this.host.conns.values()) if (c.code === code && c.hello) return c;
    return null;
  }

  tell(account, m, skip) {
    for (const c of this.tabs(account)) if (c !== skip) this.post(c, m);
  }

  /** Sends one tab a party message; a roster carries the tab's own tid so it can find its seat in the call. */
  post(c, m) {
    this.host.text(c, [0, ['e', 'party', m.t === 'state' ? { ...m, you: c.tid } : m]]);
  }

  view(p) {
    if (!p) return { t: 'state', id: null };
    const code = (account) => p.members.find((m) => m.account === account)?.code;
    return { t: 'state', id: p.id, lead: code(p.lead), max: PARTY.max, members: p.members.map((m) => [m.code, m.name, m.off ? 0 : 1, ...this.inHub(m.account)]), call: [...p.call].map(([a, tid]) => (this.host.conns.get(tid)?.sfu ? [code(a), tid, 1] : [code(a), tid])) };
  }

  /** The hub a member is inside (server/hubzone.js) as the tail of their roster row: [key], or nothing. */
  inHub(account) {
    const k = this.host.hubs?.of(account);
    return k ? [k] : [];
  }

  /** The SFU endpoints of the seats in c's party call, when c holds one of them. */
  seated(c) {
    const p = this.of.get(c.account);
    if (!p || p.call.get(c.account) !== c.tid) return [];
    const out = [];
    for (const tid of p.call.values()) {
      const ep = this.host.conns.get(tid)?.sfu;
      if (ep) out.push(ep);
    }
    return out;
  }

  /** Closes the SFU endpoint of every tab that lost its seat, and brings every seat's pulls up to date. */
  voice() {
    if (!this.sfu) return;
    for (const c of this.host.conns.values()) {
      if (!c.sfu) continue;
      if (this.of.get(c.account)?.call.get(c.account) === c.tid) this.sfu.touch(c.sfu);
      else {
        this.sfu.close(c.sfu);
        c.sfu = null;
        this.unkeep(c);
      }
    }
  }

  /** Stores a tab's SFU endpoint (its connection's `at` tells it from a later tab given the same tid). */
  keep(ep) {
    const c = ep.owner;
    if (c.sfu !== ep) return;
    this.host.ctx.storage.put(SFU_KEY + c.tid, { at: c.at, ...this.sfu.snap(ep) }).catch((err) => console.error('parties sfu', err));
  }

  unkeep(c) {
    this.host.ctx.storage.delete(SFU_KEY + c.tid).catch(() => {});
  }

  /**
   * The region woke from hibernation: each tab's stored SFU endpoint comes back, stale ones are deleted, and a seated tab
   * without one starts over (it asks for an SFU seat again; a mesh seat ignores it).
   */
  async woke() {
    const kept = await this.host.ctx.storage.list({ prefix: SFU_KEY });
    for (const [key, snap] of kept) {
      const c = this.host.conns.get(Number(key.slice(SFU_KEY.length)));
      if (this.sfu && c && c.at === snap.at && !c.sfu) c.sfu = this.sfu.open(c, snap);
      else this.host.ctx.storage.delete(key).catch(() => {});
    }
    if (!this.sfu) return;
    for (const p of this.list.values()) for (const tid of p.call.values()) {
      const c = this.host.conns.get(tid);
      if (c && !c.sfu) this.post(c, { t: 'sfu', reset: 1 });
    }
  }

  /** Sends the party's roster to every member, and to `also` (an account that just left) the empty one. */
  share(p, also) {
    this.voice();
    if (p) {
      const v = this.view(p);
      for (const m of p.members) this.tell(m.account, v);
    }
    if (also) this.tell(also, this.view(null));
  }

  /** A tab said hello: it gets its party (or none) and any invites waiting for it; a member coming back is online again. */
  seen(c) {
    this.sweep();
    const p = this.of.get(c.account);
    const m = p?.members.find((x) => x.account === c.account);
    if (m) {
      const back = !!m.off || m.name !== c.name;
      m.off = 0;
      delete m.home;
      m.name = c.name;
      m.code = c.code || m.code;
      if (back) {
        this.save();
        this.share(p);
      } else this.post(c, this.view(p));
    } else this.post(c, this.view(null));
    for (const [from, inv] of this.invites.get(c.account) ?? []) {
      if (Date.now() - inv.at < PARTY.invite) this.host.text(c, [0, ['e', 'party', { t: 'invite', from: [inv.code, inv.name], n: this.of.get(from)?.members.length ?? 1 }]]);
    }
  }

  /** A tab closed: its call seat goes, and a member with no tab left is offline until PARTY.grace runs out. */
  drop(c) {
    if (c.sfu) {
      this.sfu.close(c.sfu);
      c.sfu = null;
      this.unkeep(c);
    }
    const p = this.of.get(c.account);
    if (!p) return;
    let changed = false;
    if (p.call.get(c.account) === c.tid) {
      p.call.delete(c.account);
      changed = true;
    }
    const m = p.members.find((x) => x.account === c.account);
    if (m && !this.tabs(c.account).some((o) => o !== c)) {
      m.off = Date.now();
      delete m.home;
      changed = true;
      this.watch();
    }
    if (changed) {
      this.save();
      this.share(p);
    }
  }

  /** Looks again when the next grace runs out: a timer while the object is awake, and the Region's alarm (due) when nobody is connected. */
  watch() {
    setTimeout(() => this.sweep(), this.grace + 50);
    this.host.ctx.waitUntil?.(this.host.arm?.());
  }

  /** When the Region's alarm must next run for a member with no tab here (ms), or null. */
  due() {
    let at = Infinity;
    for (const p of this.list.values()) for (const m of p.members) if (m.off) at = Math.min(at, (m.home || m.off) + this.grace);
    return at === Infinity ? null : at;
  }

  /** Settles members offline past PARTY.grace (or a grace past their last look at home) and drops invites past PARTY.invite. */
  sweep(now = Date.now()) {
    for (const [to, map] of this.invites) {
      for (const [from, inv] of map) if (now - inv.at >= PARTY.invite) map.delete(from);
      if (!map.size) this.invites.delete(to);
    }
    for (const p of [...this.list.values()]) {
      for (const m of p.members.filter((x) => x.off && now - (x.home || x.off) >= this.grace)) this.settle(p, m);
    }
  }

  /**
   * A member has had no tab here for the grace: they keep their row only while Presence has them online inside their
   * own unit (hosting, server/visit.js), looked at again every grace as `home`. One found anywhere else or offline after
   * that starts the grace from now, and goes at its end unless they are home again.
   */
  async settle(p, m) {
    if (this.asking.has(m.account)) return;
    this.asking.add(m.account);
    let home = false;
    try {
      home = await presence(this.host.env).atHome(m.account);
    } catch (err) {
      console.error('party host', String(err));
    }
    this.asking.delete(m.account);
    if (this.of.get(m.account) !== p || !p.members.includes(m) || !m.off) return;
    const now = Date.now();
    if (now - (m.home || m.off) < this.grace) return;
    if (!home && !m.home) return this.remove(p, m.account, null);
    if (home) m.home = now;
    else {
      m.off = now;
      delete m.home;
    }
    this.save();
    this.watch();
  }

  /** What a member hosting in their unit may invite from (server/visit.js): the other members as [account, code, name, on]; null when account has no party here. */
  roster(account) {
    this.sweep();
    const p = this.of.get(account);
    return p ? p.members.filter((m) => m.account !== account).map((m) => [m.account, m.code, m.name, m.off ? 0 : 1]) : null;
  }

  /** Takes account out of p, passing the lead to the next member to have joined; a party of one is closed. */
  remove(p, account, note) {
    p.members = p.members.filter((m) => m.account !== account);
    p.call.delete(account);
    this.of.delete(account);
    if (note) this.tell(account, note);
    if (p.lead === account && p.members.length) p.lead = p.members[0].account;
    if (p.members.length < 2) {
      for (const m of p.members) {
        this.of.delete(m.account);
        this.tell(m.account, this.view(null));
      }
      this.list.delete(p.id);
      p.members = [];
    }
    this.save();
    this.share(p.members.length ? p : null, account);
  }

  message(c, m) {
    if (!Array.isArray(m) || typeof m[0] !== 'string' || !c.account) return;
    const now = Date.now();
    this.sweep(now);
    const op = m[0];
    if (op === 'invite') return this.invite(c, cleanCode(m[1]), now);
    if (op === 'yes' || op === 'no') return this.answer(c, cleanCode(m[1]), op === 'yes', now);
    const p = this.of.get(c.account);
    if (!p) return;
    if (op === 'leave') return this.remove(p, c.account, null);
    if (op === 'kick') return this.kick(c, p, cleanCode(m[1]));
    if (op === 'say') return this.say(c, p, m[1], now);
    if (op === 'call') return this.call(c, p, !!m[1], m[2] === 1);
    if (op === 'sfu') return c.sfu && this.sfu.message(c.sfu, m.slice(1));
    if (op === 'sig') return this.signal(c, p, m[1], m[2]);
    if (op === 'ping') return this.ping(c, p, m[1], m[2], m[3], m[4], now);
  }

  note(c, why, code) {
    this.host.text(c, [0, ['e', 'party', code ? { t: 'note', why, code } : { t: 'note', why }]]);
  }

  async invite(c, code, now) {
    const p = this.of.get(c.account);
    if (!code || code === c.code || (p && p.lead !== c.account)) return;
    if (!draw((c.partyAsks ||= { at: now, left: PARTY.invites.burst }), PARTY.invites.burst, PARTY.invites.ms, now)) return;
    const t = this.byCode(code);
    if (!t || t.account === c.account) return this.note(c, 'gone', code);
    if (p?.members.some((m) => m.account === t.account)) return;
    if (this.of.get(t.account)) return this.note(c, 'busy', code);
    if (p && p.members.length >= PARTY.max) return this.note(c, 'full', code);
    const blocked = await this.host.env.DB.prepare('SELECT 1 FROM blocks WHERE (account_id = ? AND blocked_id = ?) OR (account_id = ? AND blocked_id = ?)')
      .bind(c.account, t.account, t.account, c.account).first().catch(() => null);
    this.note(c, 'sent', code);
    if (blocked) return;
    const map = this.invites.get(t.account) ?? new Map();
    this.invites.set(t.account, map);
    const fresh = !map.has(c.account);
    map.set(c.account, { at: now, code: c.code, name: c.name });
    if (fresh) this.tell(t.account, { t: 'invite', from: [c.code, c.name], n: p?.members.length ?? 1 });
  }

  answer(c, code, yes, now) {
    const map = this.invites.get(c.account);
    let from = null, inv = null;
    for (const [a, i] of map ?? []) if (i.code === code) [from, inv] = [a, i];
    if (!inv) return yes && this.note(c, 'gone', code);
    map.delete(from);
    if (!map.size) this.invites.delete(c.account);
    this.tell(c.account, { t: 'drop', from: code });
    const host = this.tabs(from)[0];
    if (!yes) return host && this.note(host, 'declined', c.code);
    let p = this.of.get(from);
    if (!host || now - inv.at >= PARTY.invite || (p && p.lead !== from)) return this.note(c, 'gone', code);
    if (p && p.members.length >= PARTY.max) return this.note(c, 'full', code);
    const mine = this.of.get(c.account);
    if (mine === p && p) return;
    if (mine) this.remove(mine, c.account, null);
    if (!p) {
      p = { id: rid(), lead: from, members: [{ account: from, code: host.code, name: host.name, off: 0 }], call: new Map() };
      this.list.set(p.id, p);
      this.of.set(from, p);
      this.host.tally?.('parties');
    }
    p.members.push({ account: c.account, code: c.code, name: c.name, off: 0 });
    this.of.set(c.account, p);
    this.save();
    this.share(p);
    this.host.ctx.waitUntil?.(serverMilestone(this.host.env, [c.account, from], 'party', now));
  }

  kick(c, p, code) {
    if (p.lead !== c.account || !code) return;
    const m = p.members.find((x) => x.code === code && x.account !== c.account);
    if (m) this.remove(p, m.account, { t: 'note', why: 'kicked' });
  }

  /**
   * Party chat: the room chat's checks, sent to the other members' tabs. A replaced line (a slur or harassment) goes to
   * the sender's tab too. The line goes to the chat log (server/chatlog.js) as 'party:<id>' when sent, replaced, or
   * dropped for a mute or a flood.
   */
  say(c, p, text, now) {
    if (!staffCan(c.role, 'chatBypass')) return this.sayLine(c, p, text, now, false);
    return this.host.staffNow(c).then((bypass) => this.sayLine(c, p, text, now, bypass));
  }

  /** The party line itself; `bypass` (a mod or admin) measures the flood, harass and solicit rules without applying them (see Region chatLine). */
  sayLine(c, p, text, now, bypass) {
    if (typeof text !== 'string' || [...text].length > CHAT.max || !(text = safeText(text))) return;
    const log = (verdict, sent = null) => this.host.chatLog?.add(c, 'party:' + p.id, text, verdict, sent, now);
    let used = false;
    if (!draw((c.partyChat ||= { at: now, left: CHAT_BURST }), CHAT_BURST, CHAT_MS, now)) {
      if (!bypass) return log('dropped:flood');
      used = true;
    }
    if (muted(c, now)) {
      log('dropped:muted');
      return this.note(c, 'muted');
    }
    const names = p.members.filter((m) => m.account !== c.account).map((m) => m.name);
    const slur = bypass && hasSlur(text);
    const caught = bypass ? slur : chatOffence(this.host.env, c, c.account, 'party', text, names, now);
    if (bypass) used ||= !slur && replaced(text, names);
    const said = caught ? (c.silly = sillyLine(c.silly)) : text;
    if (caught && !bypass) this.host.ctx.waitUntil?.(caught);
    if (slur) this.host.ctx.waitUntil?.(staffChatAlert(this.host.env, c, text, 'party'));
    log(bypass ? (slur ? 'replaced:slur:staff' : maskProfanity(text) !== text ? 'masked' : used ? 'ok:staff' : 'ok') : verdictOf(text, caught), caught ? said : null);
    text = said;
    const out = { t: 'say', from: [c.code, c.name, ...(c.level > 0 ? [c.level] : [])], text };
    for (const m of p.members) this.tell(m.account, out, caught ? null : c);
  }

  /** Takes a seat in the party call for this tab (one tab per account), on the SFU when asked and on, or gives it up. A muted account can't take one. */
  call(c, p, on, sfu) {
    if (on && muted(c)) return this.note(c, 'muted');
    const had = p.call.get(c.account);
    if (on && sfu && this.sfu && !c.sfu) c.sfu = this.sfu.open(c);
    else if (on && had === c.tid) return;
    if (!on && had !== c.tid) return;
    if (on) p.call.set(c.account, c.tid);
    else p.call.delete(c.account);
    if (on && !c.voiced) {
      c.voiced = 1;
      this.host.ctx.waitUntil?.(serverMilestone(this.host.env, [c.account], 'voice'));
    }
    this.save();
    this.share(p);
  }

  /** Takes this tab's seat in the party call away (the account was muted), so the other callers drop it. */
  unseat(c) {
    const p = this.of.get(c.account);
    if (p?.call.get(c.account) === c.tid) this.call(c, p, false);
  }

  /** WebRTC signalling between two tabs that both hold a seat in the same party call, and nothing else. */
  signal(c, p, tid, s) {
    if (muted(c) || p.call.get(c.account) !== c.tid || !Number.isInteger(tid) || !s || typeof s !== 'object') return;
    if (![...p.call.values()].includes(tid) || tid === c.tid) return;
    const t = this.host.conns.get(tid);
    if (!t || JSON.stringify(s).length > SIG_MAX) return;
    this.host.text(t, [0, ['e', 'party', { t: 'sig', from: c.tid, s }]]);
  }

  /** A ping of a kind (an index into PARTY.pings.types, else the first) on a world point near the sender, for the other members' tabs only. */
  ping(c, p, x, y, z, k, now) {
    if (![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND) || !c.pos) return;
    if (Math.hypot(x - c.pos.x, z - c.pos.z) > PARTY.pings.reach) return;
    if (!draw((c.pings ||= { at: now, left: PARTY.pings.burst }), PARTY.pings.burst, PARTY.pings.ms, now)) return;
    const out = { t: 'ping', from: c.code, p: [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(z * 10) / 10], k: Number.isInteger(k) && k >= 0 && k < PARTY.pings.types.length ? k : 0, ...(c.zone ? { h: c.zone.k } : {}) };
    for (const m of p.members) this.tell(m.account, out, c);
  }
}

/** Whether c's account is muted (server/bans.js) at now. */
const muted = (c, now = Date.now()) => c.mute === -1 || c.mute > now;
