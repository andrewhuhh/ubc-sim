import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, CASINO } from '../../src/net/protocol.js';
import { count } from '../../src/activities/casino/liarsdice.js';

const ORIGIN = 'https://ubcsim.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await sleep(5);
  }
};
const room = () => 'liars-' + crypto.randomUUID().slice(0, 8);

let seq = 0;
async function player(rm, cents) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
  data.sections.wallet.keys.wallet.cents = cents;
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  const res = await worker.fetch(new Request(ORIGIN + CASINO.path + '?room=' + rm, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, id, msgs: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { p.msgs.push(JSON.parse(e.data)); });
  await until(() => p.msgs.find((m) => m[0] === 'hi'));
  p.send = (m) => ws.send(JSON.stringify(m));
  p.views = () => p.msgs.filter((m) => m[0] === 't' && m[1] === 'ld').map((m) => m[2]);
  p.view = () => p.views().at(-1);
  p.sub = async () => {
    p.send(['sub', 'ld', 'pid-' + id.slice(0, 6), true]);
    await until(() => p.view());
  };
  p.sit = async (stake, n = ++seq) => {
    p.send(['sit', 'ld', stake, n]);
    return until(() => p.msgs.find((m) => (m[0] === 'ok' || m[0] === 'no') && m[2] === n));
  };
  p.bid = (q, f, n = ++seq) => {
    const v = p.view();
    p.send(['bid', 'ld', v.g, v.r, q, f, n]);
    return n;
  };
  p.liar = (n = ++seq) => {
    const v = p.view();
    p.send(['liar', 'ld', v.g, v.r, n]);
    return n;
  };
  p.refused = (n) => until(() => p.msgs.find((m) => m[0] === 'no' && m[2] === n));
  p.cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
  return p;
}

async function seated(rm, n, stake = 1000) {
  const ps = [];
  for (let k = 0; k < n; k++) {
    const p = await player(rm, 10_000);
    await p.sub();
    ps.push(p);
  }
  for (const m of await Promise.all(ps.map((p) => p.sit(stake)))) expect(m[0]).toBe('ok');
  return ps;
}

const bidding = (p) => until(() => p.view()?.ph === 'bid' && p.view());
const turnOf = (ps, v) => ps.find((p) => p.view().me === v.tu);

describe("liar's dice dealt by the casino", () => {
  it('plays a game to one winner who takes the whole pot', async () => {
    const ps = await seated(room(), 3);
    expect(await ps[0].cents()).toBe(9000);
    expect(ps[0].view().pot).toBe(3000);
    await bidding(ps[0]);
    let moves = 0;
    while (ps[0].view().ph !== 'done') {
      const v = ps[0].view();
      if (v.ph !== 'bid') {
        await until(() => ps[0].view().ph !== v.ph || ps[0].view().r !== v.r);
        continue;
      }
      const p = turnOf(ps, v), before = ps[0].views().length;
      if (v.bid && (moves++ % 3 === 2 || v.bid.q >= 4)) p.liar();
      else p.bid(v.bid ? (v.bid.f < 6 ? v.bid.q : v.bid.q + 1) : 1, v.bid ? (v.bid.f < 6 ? v.bid.f + 1 : 2) : 2);
      await until(() => ps[0].views().length > before);
    }
    const v = ps[0].view();
    expect(v.w).toBeGreaterThanOrEqual(0);
    expect(v.s.filter((s) => s && s.n > 0)).toHaveLength(1);
    const winner = ps.find((p) => p.view().me === v.w);
    await until(async () => (await winner.cents()) === 9000 + 3000);
    const all = await Promise.all(ps.map((p) => p.cents()));
    expect(all.reduce((a, c) => a + c, 0)).toBe(30_000);
  }, 20000);

  it('never shows a player anyone else\'s dice before the call, and shows everyone\'s at the reveal', async () => {
    const rm = room();
    const watcher = await player(rm, 0);
    await watcher.sub();
    const ps = await seated(rm, 2);
    const v = await bidding(ps[0]);
    const a = turnOf(ps, v), b = ps.find((p) => p !== a);
    a.bid(1, 2);
    await until(() => b.view().tu === b.view().me && b.view().bid);
    b.liar();
    const shown = await until(() => watcher.view().ph === 'reveal' && watcher.view());
    for (const p of [...ps, watcher]) {
      for (const view of p.views()) view.s.forEach((s, i) => { if (s && i !== view.me) expect(s.d).toBeUndefined(); });
    }
    for (const p of ps) expect(p.views().some((x) => x.ph === 'bid' && x.s[x.me].d?.length === 5)).toBe(true);
    expect(watcher.views().every((x) => x.me === -1 && x.s.every((s) => !s?.d))).toBe(true);
    const dice = shown.last.dice.filter(Boolean);
    expect(dice).toHaveLength(2);
    expect(shown.last.count).toBe(dice.reduce((n, d) => n + count(d, 2), 0));
    expect(shown.last.loser).toBe(shown.last.count >= 1 ? shown.last.caller : shown.last.bid.by);
  });

  it('refuses bids out of turn, too low, on ones or past the dice in play, and a call with no bid', async () => {
    const ps = await seated(room(), 2);
    const v = await bidding(ps[0]);
    const on = turnOf(ps, v), off = ps.find((p) => p !== on);
    expect((await off.refused(off.bid(1, 3)))[3]).toBe('turn');
    expect((await on.refused(on.liar()))[3]).toBe('illegal');
    expect((await on.refused(on.bid(2, 1)))[3]).toBe('illegal');
    expect((await on.refused(on.bid(11, 6)))[3]).toBe('illegal');
    expect((await on.refused(on.bid(1.5, 3)))[3]).toBe('illegal');
    on.bid(3, 4);
    await until(() => off.view().tu === off.view().me);
    for (const [q, f] of [[3, 4], [3, 3], [2, 6]]) expect((await off.refused(off.bid(q, f)))[3]).toBe('illegal');
    expect((await on.refused(on.bid(4, 4)))[3]).toBe('turn');
    const stale = ++seq;
    off.send(['bid', 'ld', v.g, v.r + 1, 4, 4, stale]);
    expect((await off.refused(stale))[3]).toBe('turn');
    expect(off.view().bid).toEqual({ q: 3, f: 4, by: on.view().me });
  });

  it('refunds a stake taken back before the game, holds the table stake, and refuses a seat mid-game', async () => {
    const rm = room();
    const [a] = await seated(rm, 1, 800);
    const b = await player(rm, 10_000);
    await b.sub();
    expect((await b.sit(1000))[3]).toBe('stake');
    a.send(['leave', 'ld', ++seq]);
    await until(async () => (await a.cents()) === 10_000);
    expect((await b.sit(1000))[0]).toBe('ok');
    const c = await player(rm, 10_000);
    await c.sub();
    expect((await c.sit(1000))[0]).toBe('ok');
    await bidding(b);
    const d = await player(rm, 10_000);
    await d.sub();
    expect((await d.sit(1000))[3]).toBe('running');
    expect(await d.cents()).toBe(10_000);
  });

  it('moves for a player who runs out of time', async () => {
    const ps = await seated(room(), 2);
    const v = await bidding(ps[0]);
    const after = await until(() => ps[0].view().bid && ps[0].view());
    expect(after.bid).toEqual({ q: 1, f: 2, by: v.tu });
    const v2 = await until(() => ps[0].view().ph === 'reveal' && ps[0].view());
    expect(v2.last.caller).toBe(after.tu);
  });

  it('drops a disconnected player on their turn and pays the pot to the one left', async () => {
    const ps = await seated(room(), 2);
    const v = await bidding(ps[0]);
    const on = turnOf(ps, v), stay = ps.find((p) => p !== on);
    on.ws.close();
    const done = await until(() => stay.view().ph === 'done' && stay.view());
    expect(done.w).toBe(stay.view().me);
    await until(async () => (await stay.cents()) === 11_000);
    expect(await on.cents()).toBe(9000);
  });
});
