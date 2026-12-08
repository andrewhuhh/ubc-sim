// SPIKE (AGA-407, not for merge): walkers on a moving charter hull against the real Region. Each run has a helmsman
// (mode drive) at hull speed V, a walker on the deck walking forward, and an observer; it counts the walker's states the
// region relays and the anomalies it logs. Scheme 'walk': the walker sends world position in walk mode (today's code).
// Scheme 'deck': the walker sends mode drive with a deck marker and deck-local coordinates in the drive floats.
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 4000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function player(room, x, name) {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account.id;
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, account, text: [], got: [], tid: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') p.text.push(JSON.parse(e.data));
    else e.data.arrayBuffer().then((b) => {
      const dv = new DataView(b);
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) p.got.push({ tid: dv.getUint16(o, true), a: readState(dv, o + 2) });
    });
  });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.state = (seq, x2, z2, mode, drive) => {
    const a = [seq, x2, 1, z2, 0, mode, 3, 0];
    if (drive) a.push(drive);
    const buf = new ArrayBuffer(1 + stateBytes(a));
    const dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, a);
    ws.send(buf);
  };
  p.ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
  return p;
}

/** One run: hull at v m/s for secs s, walker walking forward at walk m/s; after fall s the walker goes overboard (swim) coasting at hull speed decaying 1.5 m/s². */
async function run({ v, walk = 3, scheme = 'walk', secs = 16, fall = null, every = 83 }) {
  const room = 'spike-' + crypto.randomUUID().slice(0, 8);
  const obs = await player(room, 0, 'Obs'), helm = await player(room, 5, 'Helm'), walker = await player(room, 5, 'Walk');
  await until(() => obs.text.some((m) => m[0] === '+' && m[1] === walker.tid) && obs.text.some((m) => m[0] === '+' && m[1] === helm.tid));
  const t0 = Date.now();
  let seq = 1, sent = 0, hx = 5, wx = 5, lz = -4, coast = null, last = t0;
  const DRIVE = 7, WALK = 1, SWIM = 5;
  while (Date.now() - t0 < secs * 1000) {
    await wait(every);
    const now = Date.now(), dt = (now - last) / 1000;
    last = now;
    hx += v * dt;
    const t = (now - t0) / 1000;
    helm.state(seq++, hx, 0, DRIVE, [3, 1, 0, 0, 0, 0]);
    obs.state(0, hx, 3, DRIVE, [3, 1, 0, 0, 0, 1]);
    if (fall != null && t > fall) {
      coast ??= { s: v + walk };
      coast.s = Math.max(0, coast.s - 1.5 * dt);
      wx += coast.s * dt;
      walker.state(seq++, wx, 0, SWIM);
    } else {
      lz += walk * dt;
      if (lz > 5) lz = -5;
      wx = hx + lz;
      walker.state(seq++, wx, 0, scheme === 'deck' ? DRIVE : WALK, scheme === 'deck' ? [3, 1, 0, 0.8, lz, 32] : null);
    }
    sent++;
  }
  await wait(400);
  const flags = await runInDurableObject(env.REGION.get(env.REGION.idFromName(room + '/0')), (r) => { const c = [...r.conns.values()].find((c) => c.tid === walker.tid); return { ...(c?.flags || {}), _mv: { n: JSON.stringify(c?.mv), pos: JSON.stringify(c?.pos) } }; });
  const mine = obs.got.filter((g) => g.tid === walker.tid);
  const deckOk = scheme !== 'deck' || mine.every((g) => g.a[8]?.[5] === 32);
  const anomalies = (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(walker.account).all()).results.map((r) => r.kind);
  let firstDrop = null;
  const seqs = new Set(mine.map((g) => g.a[0]));
  for (let s = 2; s < seq; s += 2) if (!seqs.has(s)) { firstDrop = Math.round(((s / 2) * 83) / 100) / 10; break; }
  for (const p of [obs, helm, walker]) p.ws.close(1000);
  return { every, scheme, v, walk, fall, world: v + walk, sent, relayed: mine.length, firstRefusedAtS: firstDrop, deckOk, anomalies: [...new Set(anomalies)].join(','), flags: Object.fromEntries(Object.entries(flags || {}).map(([k, f]) => [k, f.n ?? f])) };
}

describe('SPIKE charter deck walkers', () => {
  it('measures relays and refusals', async () => {
    const runs = [
      ...[8, 12, 16, 20, 25, 30, 40, 60].map((v) => ({ v })),
      { v: 100, walk: 0, every: 83 },
      { v: 300, walk: 0, every: 16, secs: 6 },
      { v: 40, walk: 0, every: 500 },
      { v: 12, walk: 6.5 },
      { v: 30, walk: 6.5 },
      { v: 40, scheme: 'deck' },
      { v: 12, fall: 6 },
      { v: 25, fall: 6 },
    ];
    const out = await Promise.all(runs.map(run));
    console.log('SPIKE_RESULTS ' + JSON.stringify(out));
    expect(out.length).toBe(runs.length);
  }, 60000);
});
