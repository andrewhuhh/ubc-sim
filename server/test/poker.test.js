import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, CASINO } from '../../src/net/protocol.js';
import { best } from '../../src/activities/casino/holdem.js';
import { POKER } from '../../src/activities/casino/house.js';

const ORIGIN = 'https://ubcsim.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await sleep(5);
  }
};
const room = () => 'poker-' + crypto.randomUUID().slice(0, 8);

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
  p.views = () => p.msgs.filter((m) => m[0] === 't' && m[1] === 'pk').map((m) => m[2]);
  p.view = () => p.views().at(-1);
  p.sub = async () => {
    p.send(['sub', 'pk', 'pid-' + id.slice(0, 6), true]);
    await until(() => p.view());
  };
  p.sit = async (buy, n = ++seq) => {
    p.send(['sit', 'pk', buy, n]);
    return until(() => p.msgs.find((m) => (m[0] === 'ok' || m[0] === 'no') && m[2] === n));
  };
  p.act = (a, to = 0, n = ++seq) => {
    p.send(['act', 'pk', p.view().n, a, to, n]);
    return n;
  };
  p.refused = (n) => until(() => p.msgs.find((m) => m[0] === 'no' && m[2] === n));
  p.cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
  return p;
}

const chipsOn = (v) => v.s.reduce((a, s) => a + (s ? s.st + (s.tt || 0) : 0), 0);
const dealt = (p) => until(() => p.view()?.n >= 1 && p.view().ph !== 'idle' && p.view());
const turnOf = (ps, v) => ps.find((p) => p.view().me === v.tu);

async function seated(rm, buys) {
  const ps = [];
  for (const b of buys) {
    const p = await player(rm, 10_000);
    await p.sub();
    expect((await p.sit(b))[0]).toBe('ok');
    ps.push(p);
  }
  return ps;
}

describe('poker dealt by the casino', () => {
  it('plays a hand to the right winner with every chip accounted for', async () => {
    const ps = await seated(room(), [1000, 1500]);
    expect(await ps[0].cents()).toBe(9000);
    expect((await ps[0].sit(1000))[3]).toBe('seated');
    await dealt(ps[0]);
    while (ps[0].view().ph !== 'done') {
      const v = ps[0].view(), before = ps[0].views().length;
      expect(chipsOn(v)).toBe(2500);
      turnOf(ps, v).act(v.bet > v.s[v.tu].bt ? 'call' : 'check');
      await until(() => ps[0].views().length > before);
    }
    const v = ps[0].view();
    expect(chipsOn(v)).toBe(2500);
    expect(v.r.show).toBe(true);
    const score = v.s.map((s) => (s ? best([...s.c, ...v.b]).score : -1)), top = Math.max(...score);
    expect([...v.r.pots[0].winners].sort()).toEqual(score.map((x, i) => (x === top ? i : -1)).filter((i) => i >= 0));
    for (const p of ps) p.send(['leave', 'pk', ++seq]);
    await until(async () => (await ps[0].cents()) + (await ps[1].cents()) === 20_000);
  });

  it('refuses an action out of turn and an illegal raise', async () => {
    const ps = await seated(room(), [1000, 1000]);
    const v = await dealt(ps[0]);
    const on = turnOf(ps, v), off = ps.find((p) => p !== on);
    expect((await off.refused(off.act('call')))[3]).toBe('turn');
    for (const to of [v.bet + 1, 1e9, 112.5]) expect((await on.refused(on.act('raise', to)))[3]).toBe('illegal');
    expect(on.view().tu).toBe(v.tu);
    expect(chipsOn(on.view())).toBe(2000);
  });

  it('applies a replayed action once', async () => {
    const ps = await seated(room(), [1000, 1000]);
    const v = await dealt(ps[0]);
    const on = turnOf(ps, v), n = ++seq, to = v.bet + POKER.bb * 2;
    on.send(['act', 'pk', v.n, 'raise', to, n]);
    await until(() => on.view().tu !== v.tu);
    on.send(['act', 'pk', v.n, 'raise', to, n]);
    on.send(['act', 'pk', v.n, 'raise', to, n - 1]);
    await sleep(150);
    expect(on.view().s[v.tu].tt).toBe(to);
    expect(chipsOn(on.view())).toBe(2000);
  });

  it('never sends a hole card to anyone else before the showdown', async () => {
    const rm = room();
    const watcher = await player(rm, 0);
    await watcher.sub();
    const ps = await seated(rm, [1000, 1000]);
    await dealt(ps[0]);
    await until(() => watcher.view().ph !== 'idle');
    for (const p of ps) {
      expect(p.view().s[p.view().me].c).toHaveLength(2);
      for (const view of p.views()) view.s.forEach((s, i) => { if (s && i !== view.me && !view.r?.show) expect(s.c).toBeUndefined(); });
    }
    expect(watcher.views().every((v) => v.me === -1 && v.s.every((s) => !s?.c))).toBe(true);
  });

  it('folds a disconnected seat on its turn and cashes it out when the hand ends', async () => {
    const ps = await seated(room(), [1000, 1000]);
    const v = await dealt(ps[0]);
    const [gone, stay] = ps, lost = v.s[v.me].tt, me = stay.view().me;
    gone.ws.close();
    if (v.tu === me) stay.act('call');
    const done = await until(() => stay.view().ph === 'done' && stay.view());
    expect(done.r.pots[0].winners).toEqual([me]);
    expect(done.s[me].st).toBe(1000 + lost);
    await until(async () => (await gone.cents()) === 10_000 - lost);
  });
});
