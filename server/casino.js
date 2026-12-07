import { DurableObject } from 'cloudflare:workers';
import { CASINO, NEWS, BAN } from '../src/net/protocol.js';
import { WHEEL, BIG_SIX, rand, rouletteReturn, chuckReturn, bigSixReturn } from '../src/activities/casino/rules.js';
import { cleanBets, rouletteSpot, diceFace, bigSixSpot, ROULETTE, DICE, BIG6 } from '../src/activities/casino/house.js';
import { tableMove, tableUndo } from './econ.js';
import { logAnomaly } from './save.js';
import { announce, roundEvent } from './news.js';
import { countRound } from './stats.js';
import { BlackjackTables } from './blackjack.js';
import { PokerTable, POKER_TABLE } from './poker.js';
import { LiarsTable, LIARS_TABLE } from './liars.js';
import { RACE_MIN, RACE_REVEAL, raceSpot, raceOrder, raceReturn } from '../src/activities/casino/racedata.js';
import { generatedName } from '../src/net/autoname.js';

const BURST = 30, RATE = 10, HIST = 12, RETRY_MS = 5000, FLAG_MS = 30000;

/** The shared-round games: which spots take bets, the minimum each player stakes per round, how long the draw animates on the clients, the draw and the payout, and the clock they run on. */
const GAMES = {
  rl: { game: 'roulette', name: 'Roulette', ok: rouletteSpot, min: ROULETTE.min, reveal: ROULETTE.reveal, draw: () => ({ n: WHEEL[rand(37)] }), pay: (bets, o) => rouletteReturn(bets, o.n) },
  dc: { game: 'dice', name: 'Dice', ok: diceFace, min: DICE.min, reveal: DICE.reveal, draw: () => ({ dice: [rand(6) + 1, rand(6) + 1, rand(6) + 1] }), pay: (bets, o) => chuckReturn(bets, o.dice) },
  b6: { game: 'bigsix', name: 'Big Six', ok: bigSixSpot, min: BIG6.min, reveal: BIG6.reveal, draw: () => ({ i: rand(BIG_SIX.length) }), pay: (bets, o) => bigSixReturn(bets, o.i) },
  hr: { game: 'race', name: NEWS.games.race, ok: raceSpot, min: RACE_MIN, reveal: RACE_REVEAL, race: true, draw: (r) => ({ order: raceOrder(r) }), pay: (bets, o, r) => raceReturn(bets, o.order, r) },
};

/**
 * One room's casino. The server deals every table here: players hold one WebSocket each (hibernation API),
 * subscribe to the tables they are at or watching, and bet through it. Stakes and payouts go through the account's
 * wallet with tableMove (server/econ.js), keyed per move so nothing applies twice. Round state is kept in storage,
 * so a restart mid-round still draws and pays it. Every table takes its stakes through stake(), which records the intent
 * in storage ('pend') before the wallet moves, so a stake the table never kept goes back even across a restart.
 */
export class Casino extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.timing = timing(env);
    this.k = this.timing.round / CASINO.round;
    this.byWs = new WeakMap();
    this.rounds = {};
    this.pend = [];
    this.flying = new Set();
    this.bj = new BlackjackTables(this);
    this.poker = new PokerTable(this, this.k);
    this.liars = new LiarsTable(this, this.k);
    this.seated = { [POKER_TABLE]: this.poker, [LIARS_TABLE]: this.liars };
    for (const ws of ctx.getWebSockets()) this.add(ws, ws.deserializeAttachment() || {});
    ctx.blockConcurrencyWhile(async () => {
      for (const id of Object.keys(GAMES)) this.rounds[id] = (await ctx.storage.get('round:' + id)) || { r: 0, bets: {}, hist: [], owe: [] };
      this.room = (await ctx.storage.get('room')) || '';
      this.pend = (await ctx.storage.get('pend')) || [];
      await this.bj.load();
      await this.poker.load();
      await this.liars.load();
    });
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const room = request.headers.get('X-Room') || '';
    if (room && room !== this.room) await this.ctx.storage.put('room', (this.room = room));
    const [client, server] = Object.values(new WebSocketPair());
    const att = { account: request.headers.get('X-Account') || '', name: decodeURIComponent(request.headers.get('X-Name') || '') || generatedName(request.headers.get('X-Account')), subs: [] };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    const c = this.add(server, att);
    this.text(c, ['hi', Date.now(), this.timing]);
    return new Response(null, { status: 101, webSocket: client });
  }

  add(ws, a) {
    const c = { ws, account: a.account || '', name: String(a.name || generatedName(a.account)).slice(0, 18), subs: new Set(a.subs || []), at: new Set(a.at || []), pid: a.pid || '', bj: a.bj || null, seq: 0, tokens: BURST, filled: Date.now(), flags: {} };
    this.byWs.set(ws, c);
    return c;
  }

  conns() {
    return this.ctx.getWebSockets().map((ws) => this.byWs.get(ws)).filter(Boolean);
  }

  text(c, m) {
    try { c.ws.send(JSON.stringify(m)); } catch {}
  }

  remember(c) {
    try { c.ws.serializeAttachment({ account: c.account, name: c.name, subs: [...c.subs], at: [...c.at], pid: c.pid, bj: c.bj }); } catch {}
  }

  take(c) {
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  async webSocketMessage(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || typeof data !== 'string' || data.length > CASINO.textMax || !this.take(c)) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (Array.isArray(m) && m[0] === 'ping') return this.text(c, ['pong', Number.isFinite(m[1]) ? m[1] : 0, Date.now()]);
    if (Array.isArray(m) && m[1] === 'bj') {
      await this.bj.message(c, m);
      return this.arm();
    }
    if (!Array.isArray(m) || !(Object.hasOwn(GAMES, m[1]) || Object.hasOwn(this.seated, m[1]))) return;
    const [kind, id] = m;
    if (kind === 'sub') {
      const fresh = !c.subs.has(id), at = !!m[3];
      c.subs.add(id);
      if (typeof m[2] === 'string') c.pid = m[2].slice(0, 24);
      const moved = at !== c.at.has(id);
      if (at) c.at.add(id);
      else c.at.delete(id);
      this.remember(c);
      if (fresh) this.text(c, ['t', id, this.seated[id] ? await this.seated[id].sub(c) : this.snapshot(id, c, Date.now())]);
      if (moved) this.who(id);
      await this.arm();
    } else if (kind === 'unsub') {
      c.subs.delete(id);
      const moved = c.at.delete(id);
      this.remember(c);
      if (moved) this.who(id);
    } else if (this.seated[id]) {
      await this.seated[id].on(c, m);
      await this.arm();
    } else if (kind === 'bet' || kind === 'clear') {
      const seq = kind === 'bet' ? m[4] : m[3];
      if (!Number.isSafeInteger(seq) || seq <= c.seq) return this.flag(c, 'replay', { seq });
      c.seq = seq;
      if (kind === 'bet') await this.bet(c, id, m[2], m[3], seq);
      else await this.clear(c, id, m[2], seq);
      await this.arm();
    }
  }

  /** The round a table is on at now, drawing an older one first if its alarm never came. */
  async current(id, now) {
    const r = Math.floor(now / this.clock(id).round);
    const st = this.rounds[id];
    if (st.r === r) return st;
    if (!st.out && Object.keys(st.bets).length) await this.draw(id);
    return (this.rounds[id] = { r, bets: {}, hist: st.hist, owe: st.owe });
  }

  /** The round clock a table runs on: the races have their own. */
  clock(id) {
    return GAMES[id]?.race ? this.timing.race : this.timing;
  }

  open(id, r, now) {
    const { round, shut } = this.clock(id);
    return r === Math.floor(now / round) && now % round < shut;
  }

  async bet(c, id, r, bets, seq) {
    const g = GAMES[id], now = Date.now();
    if (!c.account) return this.text(c, ['no', id, seq, 'offline']);
    if (!this.open(id, r, now)) {
      this.flag(c, 'late', { t: g.game, r, at: now % this.clock(id).round });
      return this.text(c, ['no', id, seq, 'closed']);
    }
    const b = cleanBets(bets, g.ok);
    if (!b || !b.total) return this.text(c, ['no', id, seq, 'bad_bet']);
    const st = await this.current(id, now);
    if ((st.bets[c.account]?.staked || 0) + b.total < g.min) return this.text(c, ['no', id, seq, 'min']);
    const key = id + ':' + r + ':' + c.account + ':' + crypto.randomUUID();
    const m = await this.stake(id, c.account, key, b.total, g.game);
    if (!m.ok) return this.text(c, ['no', id, seq, m.err]);
    if (st.out || this.rounds[id] !== st || !this.open(id, r, Date.now())) {
      await this.unstake();
      return this.text(c, ['no', id, seq, 'closed']);
    }
    const mine = (st.bets[c.account] ||= { name: c.name, bets: {}, staked: 0 });
    for (const [k, v] of Object.entries(b.bets)) mine.bets[k] = (mine.bets[k] || 0) + v;
    mine.staked += b.total;
    this.drop(key);
    await this.save(id);
    this.text(c, ['ok', id, seq, mine.bets]);
    this.felt(id);
  }

  async clear(c, id, r, seq) {
    const g = GAMES[id], now = Date.now();
    if (!this.open(id, r, now)) return this.text(c, ['no', id, seq, 'closed']);
    const st = await this.current(id, now);
    const mine = st.bets[c.account];
    if (!mine) return this.text(c, ['ok', id, seq, {}]);
    delete st.bets[c.account];
    st.owe.push({ account: c.account, c: mine.staked, key: id + ':' + r + ':' + c.account + ':clear:' + crypto.randomUUID(), game: g.game, name: mine.name });
    await this.save(id);
    this.text(c, ['ok', id, seq, {}]);
    this.felt(id);
    await this.payOwed(id);
  }

  /**
   * Takes a stake of c cents from an account's wallet for table id, with the intent stored first. The table keeps the
   * stake by calling drop(key) before the save() that puts it on the table, which writes both at once; a stake it
   * never keeps goes back through unstake(). Returns what tableMove returns.
   */
  async stake(id, account, key, c, game) {
    this.pend.push({ id, account, key, c, game });
    this.flying.add(key);
    try {
      await this.ctx.storage.put('pend', this.pend);
      await this.arm();
      const m = await tableMove(this.env, account, key, -c, game);
      if (!m.ok) {
        this.drop(key);
        await this.ctx.storage.put('pend', this.pend);
      }
      return m;
    } finally {
      this.flying.delete(key);
    }
  }

  drop(key) {
    this.pend = this.pend.filter((o) => o.key !== key);
  }

  /** Takes back every stake no table kept and none is still asking for (tableUndo); one that fails waits for the next alarm. */
  async unstake() {
    for (const o of [...this.pend]) {
      if (this.flying.has(o.key) || !this.pend.includes(o)) continue;
      const m = await tableUndo(this.env, o.account, o.key, -o.c, o.game).catch(() => ({ ok: false }));
      if (!m.ok) continue;
      this.drop(o.key);
      await this.ctx.storage.put('pend', this.pend);
      if (m.c) for (const c of this.conns()) if (c.account === o.account) this.text(c, ['paid', o.id, m.c]);
    }
  }

  /** Stores key k with the stakes still pending, in one write. */
  store(k, v) {
    return this.ctx.storage.put({ [k]: v, pend: this.pend });
  }

  /** Draws the table's round, records what each player is owed, tells the table, then pays. */
  async draw(id) {
    const g = GAMES[id], st = this.rounds[id];
    if (st.out) return;
    st.out = g.draw(st.r);
    st.hist = [st.out, ...st.hist].slice(0, HIST);
    const results = {};
    for (const [account, p] of Object.entries(st.bets)) {
      const pay = g.pay(p.bets, st.out, st.r);
      results[account] = { stake: p.staked, pay };
      if (pay) st.owe.push({ account, c: pay, key: id + ':' + st.r + ':' + account + ':pay', game: g.game, name: p.name });
      this.settled(account, g.name, pay - p.staked, Math.round(g.reveal * this.k));
    }
    await this.save(id);
    for (const c of this.conns()) if (c.subs.has(id) || results[c.account]) this.text(c, ['draw', id, st.r, st.out, results[c.account] || { stake: 0, pay: 0 }]);
    await this.payOwed(id);
  }

  async payOwed(id) {
    const st = this.rounds[id];
    for (const o of [...st.owe]) {
      const m = await tableMove(this.env, o.account, o.key, o.c, o.game);
      if (!m.ok && m.err === 'busy') continue;
      st.owe = st.owe.filter((x) => x !== o);
      await this.save(id);
      if (!m.ok || m.dup) continue;
      for (const c of this.conns()) if (c.account === o.account) this.text(c, ['paid', id, m.c]);
    }
  }

  /**
   * The one hook every table calls when a round or hand settles: once per player with their net result in cents (payouts
   * less every stake that round, splits and doubles included) and the game's name from NEWS.games. Big wins and losses
   * go to the room (roundEvent in server/news.js) after ms, once the clients' animation of the result has landed, and
   * the round goes on the player's casino stats (server/stats.js).
   */
  settled(account, game, net, after = 0) {
    this.ctx.waitUntil?.(countRound(this.env, account, game, net));
    const e = roundEvent(account, game, net);
    if (e) this.ctx.waitUntil?.(after ? new Promise((r) => setTimeout(r, after)).then(() => announce(this.env, this.room, [e])) : announce(this.env, this.room, [e]));
  }

  felt(id) {
    for (const c of this.conns()) if (c.subs.has(id)) this.text(c, ['felt', id, this.rounds[id].r, this.feltFor(id, c)]);
  }

  /** Tells a table's watchers which players (their net ids) are at it, so focused views keep them in sight. */
  who(id) {
    const out = JSON.stringify(['who', id, this.at(id)]);
    for (const c of this.conns()) if (c.subs.has(id)) try { c.ws.send(out); } catch {}
  }

  at(id) {
    return [...new Set(this.conns().filter((c) => c.at.has(id) && c.pid).map((c) => c.pid))];
  }

  feltFor(id, c) {
    return Object.entries(this.rounds[id].bets).map(([account, p]) => [p.name, p.bets, account === c.account ? 1 : 0]);
  }

  snapshot(id, c, now) {
    const st = this.rounds[id], r = Math.floor(now / this.clock(id).round), live = st.r === r;
    return { now, r, out: live ? st.out || null : null, hist: st.hist.slice(live && st.out ? 1 : 0), felt: live ? this.feltFor(id, c) : [], who: this.at(id) };
  }

  save(id) {
    return this.store('round:' + id, this.rounds[id]);
  }

  /** Wakes at the next draw while anyone watches a table, has bets down or is owed money. */
  async arm() {
    const now = Date.now(), rounds = Object.values(this.rounds);
    const owed = this.pend.length || rounds.some((st) => st.owe.length);
    let at = Math.min(this.bj.next(now) ?? Infinity, this.poker.due(now) ?? Infinity, this.liars.due(now) ?? Infinity);
    if (owed) at = Math.min(at, now + RETRY_MS);
    for (const id of Object.keys(GAMES)) {
      const st = this.rounds[id];
      if (!st.owe.length && (st.out || !Object.keys(st.bets).length) && !this.conns().some((c) => c.subs.has(id))) continue;
      const { round, draw } = this.clock(id);
      let next = Math.floor(now / round) * round + draw;
      if (next <= now) next += round;
      at = Math.min(at, next);
    }
    if (at === Infinity) return;
    const cur = await this.ctx.storage.getAlarm();
    if (cur == null || cur > at || cur < now) await this.ctx.storage.setAlarm(at);
  }

  async alarm() {
    const now = Date.now();
    if (this.pend.length) await this.unstake();
    for (const id of Object.keys(GAMES)) {
      if (this.rounds[id].owe.length) await this.payOwed(id);
      const st = await this.current(id, now), { round, draw } = this.clock(id);
      if (now % round >= draw && !st.out) await this.draw(id);
    }
    await this.bj.alarm();
    await this.poker.alarm(now);
    await this.liars.alarm(now);
    await this.arm();
  }

  /** Logs a refused message to anomalies at most once per FLAG_MS per connection and kind. */
  flag(c, kind, detail) {
    const f = (c.flags[kind] ||= { n: 0, at: -Infinity });
    f.n++;
    const now = Date.now();
    if (now - f.at < FLAG_MS || !c.account) return;
    f.at = now;
    const n = f.n;
    f.n = 0;
    this.ctx.waitUntil?.(logAnomaly(this.env, c.account, { kind: 'casino_' + kind, detail: { ...detail, n } }, now));
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
    await this.dropped(ws);
  }

  webSocketError(ws) {
    return this.dropped(ws);
  }

  /** RPC from the Worker (server/bans.js): closes a banned account's sockets here with BAN.kick (or a staff kick's close code). */
  async ban(account, close = BAN.kick) {
    for (const c of this.conns()) {
      if (c.account !== account) continue;
      try { c.ws.close(close, close === BAN.kick ? 'banned' : 'kicked'); } catch {}
      await this.dropped(c.ws);
    }
  }

  async dropped(ws) {
    const c = this.byWs.get(ws);
    this.byWs.delete(ws);
    if (!c) return;
    for (const id of c.at) this.who(id);
    if (c.bj) await this.bj.gone(c);
    await this.poker.gone(c);
    await this.liars.gone(c);
    await this.arm();
  }
}

/** The round clocks from CASINO in protocol.js, scaled to CASINO_ROUND_MS where that is set (the tests). */
function timing(env) {
  const round = Number(env.CASINO_ROUND_MS) || CASINO.round, k = round / CASINO.round, R = CASINO.race;
  return { round, shut: Math.round(CASINO.shut * k), draw: Math.round(CASINO.draw * k), race: { round: Math.round(R.round * k), shut: Math.round(R.shut * k), draw: Math.round(R.draw * k) } };
}
