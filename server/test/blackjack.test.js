import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, CASINO } from '../../src/net/protocol.js';
import { BJ } from '../../src/activities/casino/house.js';
import { bjSettle } from '../../src/activities/casino/rules.js';

const ORIGIN = 'https://ubcsim.test';
const K = Number(env.CASINO_ROUND_MS) / CASINO.round;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await sleep(10);
  }
};
const room = () => 'bj-' + crypto.randomUUID().slice(0, 8);
const dealer = (rm) => env.CASINO.get(env.CASINO.idFromName(rm));

let seq = 0;
async function player(rm, cents) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  if (cents != null) {
    await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = cents;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  }
  const res = await worker.fetch(new Request(ORIGIN + CASINO.path + '?room=' + rm, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, id, raw: [], msgs: [] };
  ws.accept();
  ws.addEventListener('message', (e) => {
    p.raw.push(e.data);
    p.msgs.push(JSON.parse(e.data));
  });
  await until(() => p.msgs.find((m) => m[0] === 'hi'));
  p.send = (m) => ws.send(JSON.stringify(m));
  p.views = () => p.msgs.filter((m) => m[0] === 't' && m[1] === 'bj').map((m) => m[2]);
  p.view = () => p.views().at(-1);
  p.watch = async () => {
    p.send(['sub', 'bj', 'pid-' + id.slice(0, 6), false]);
    await until(() => p.view());
  };
  p.ask = async (kind, ...args) => {
    const n = ++seq;
    p.send([kind, 'bj', ...args, n]);
    return until(() => p.msgs.find((m) => (m[0] === 'ok' || m[0] === 'no') && m[2] === n));
  };
  p.cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
  p.mine = (v = p.view()) => v.seats.findIndex((s) => s?.me);
  return p;
}

/** Waits for a view of a fresh betting window (round > n) on table id. */
const betting = (p, n = -1) => until(() => p.views().find((v) => v.phase === 'bet' && v.n > n));
/** The cards a round took off the shoe, in the order a round where nobody hits deals them. */
const dealt = (v) => {
  const seats = v.seats.filter((s) => s?.hands.length);
  const out = [];
  for (let k = 0; k < 2; k++) {
    for (const s of seats) out.push(s.hands[0].cards[k]);
    out.push(v.dealer[k]);
  }
  return [...out, ...v.dealer.slice(2)];
};

describe('blackjack tables', () => {
  it('seats exactly four of five simultaneous players and opens a second table for the fifth, which goes away when empty', async () => {
    const rm = room();
    const ps = await Promise.all([0, 1, 2, 3, 4].map(() => player(rm, 1000)));
    for (const p of ps) await p.watch();
    const answers = await Promise.all(ps.map((p) => p.ask('sit')));
    expect(answers.every((m) => m[0] === 'ok')).toBe(true);
    const tables = await Promise.all(ps.map((p) => until(() => p.views().find((v) => p.mine(v) >= 0))));
    expect(tables.filter((v) => v.id === 'bj')).toHaveLength(4);
    const extra = tables.findIndex((v) => v.id === 'bj1');
    expect(extra).toBeGreaterThanOrEqual(0);
    expect(new Set(tables.filter((v) => v.id === 'bj').map((v) => v.seats.findIndex((s) => s?.me))).size).toBe(4);
    expect((await ps[extra].ask('sit'))[3]).toBe('seated');
    expect((await ps[extra].ask('quit'))[0]).toBe('ok');
    await until(() => ps[extra].view().id === 'bj');
    expect(await runInDurableObject(dealer(rm), (o, state) => state.storage.get('bj:bj1'))).toBeUndefined();
  });

  it('deals from a persisted four-deck shoe in order and reshuffles at the cut card', async () => {
    const rm = room();
    const p = await player(rm, 100_000);
    await p.watch();
    await p.ask('sit');
    const shoe = async () => (await runInDurableObject(dealer(rm), (o, state) => state.storage.get('bj:bj'))).shoe;
    let v = await betting(p);
    const first = await shoe();
    expect(first.cards).toHaveLength(208);
    const count = new Map();
    for (const c of first.cards) count.set(c, (count.get(c) || 0) + 1);
    expect(count.size).toBe(52);
    expect([...count.values()].every((n) => n === BJ.decks)).toBe(true);
    const seen = [];
    for (let r = 0; r < 3; r++) {
      expect((await p.ask('bet', 200))[0]).toBe('ok');
      const done = await until(() => p.views().find((x) => x.phase === 'done' && x.n === v.n), 6000);
      seen.push(...dealt(done));
      v = await betting(p, v.n);
    }
    expect(seen).toEqual(first.cards.slice(0, seen.length));
    expect((await shoe()).pos).toBe(seen.length);

    await runInDurableObject(dealer(rm), async (o, state) => {
      const t = o.bj.tables.get('bj');
      t.shoe.pos = t.shoe.cards.length - BJ.cut + 1;
      await state.storage.put('bj:bj', t);
    });
    expect((await p.ask('bet', 200))[0]).toBe('ok');
    await until(() => p.msgs.find((m) => m[0] === 'shuffle' && m[2] === 'bj'));
    const done = await until(() => p.views().find((x) => x.phase === 'done' && x.n === v.n), 6000);
    const next = await shoe();
    expect(next.cards).not.toEqual(first.cards);
    expect(dealt(done)).toEqual(next.cards.slice(0, dealt(done).length));
  });

  it('refuses a move out of turn, from a watcher or for another seat, and never sends the hole card before the dealer plays', async () => {
    const rm = room();
    const a = await player(rm, 100_000), b = await player(rm, 100_000), w = await player(rm);
    for (const p of [a, b, w]) await p.watch();
    await a.ask('sit');
    await b.ask('sit');
    let v = await betting(a);
    let hole = null;
    for (let r = 0; r < 8 && hole == null; r++) {
      expect((await a.ask('bet', 500))[0]).toBe('ok');
      expect((await b.ask('bet', 500))[0]).toBe('ok');
      const at = await until(() => a.views().find((x) => x.n === v.n && (x.phase === 'done' || x.phase === 'play')));
      if (at.phase === 'play') {
        const [seat] = at.turn;
        const other = seat === a.mine(at) ? b : a;
        expect((await other.ask('hit'))[3]).toBe('turn');
        expect((await w.ask('hit'))[3]).toBe('seat');
        hole = (await runInDurableObject(dealer(rm), (o) => o.bj.tables.get('bj').dealer))[1];
        expect((await (seat === a.mine(at) ? a : b).ask('stand'))[0]).toBe('ok');
      }
      v = await betting(a, v.n);
    }
    expect(hole).not.toBeNull();
    for (const p of [a, b, w]) {
      for (const x of p.views()) {
        if (x.phase === 'play') {
          expect(x.dealer).toHaveLength(1);
          expect(x.hole).toBe(true);
        }
        if (x.phase !== 'done') expect(x.dealer.length).toBeLessThanOrEqual(1);
      }
      expect(p.raw.some((m) => /"shoe":[[{]/.test(m))).toBe(false);
    }
  });

  it('stands a player who disconnects mid-hand, settles and pays the account, then frees the seat', async () => {
    const rm = room();
    const w = await player(rm);
    await w.watch();
    for (let tries = 0; tries < 8; tries++) {
      const p = await player(rm, 10_000);
      await p.watch();
      await p.ask('sit');
      const v = await betting(p);
      expect((await p.ask('bet', 1000))[0]).toBe('ok');
      const at = await until(() => p.views().find((x) => x.n === v.n && (x.phase === 'done' || x.phase === 'play')));
      if (at.phase !== 'play') {
        await p.ask('quit');
        await until(async () => (await p.cents()) === 10_000 - 1000 + at.seats[p.mine(at)].pay);
        p.ws.close();
        continue;
      }
      const seat = p.mine(at);
      p.ws.close();
      const done = await until(() => w.views().find((x) => x.n === v.n && x.phase === 'done'));
      expect(done.seats[seat].gone).toBe(true);
      const pay = done.seats[seat].hands.reduce((s, h) => s + Math.floor(bjSettle(h, done.dealer).pay), 0);
      expect(done.seats[seat].pay).toBe(pay);
      await until(async () => (await p.cents()) === 10_000 - 1000 + pay);
      await until(() => w.views().find((x) => x.n > v.n && !x.seats[seat]));
      return;
    }
    throw new Error('never dealt a hand that needed a turn');
  });
});
