import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { muteAccount } from '../bans.js';
import { SESSION_COOKIE, RT, PRESENCE, regionName } from '../../src/net/protocol.js';
import { ZONES, ROUND, CALL, callLine, goLine, seasonSkin } from '../../src/activities/ballfight/fightdata.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const presence = () => env.PRESENCE.get(env.PRESENCE.idFromName('global'));

/** A player in `room` with a region and a presence socket, standing in fight zone `z` (-1 for nowhere); `fresh` keeps the new-player limits. */
async function player(room, name, z, { fresh = false } = {}) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  if (!fresh) await established(id);
  await c.call('PUT', '/api/profile', { body: { name } });
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), env)).webSocket;
  const p = { c, id, code, name, ws, text: [], pres: [] };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  pws.addEventListener('message', (e) => p.pres.push(JSON.parse(e.data)));
  await until(() => p.text.find((m) => m[0] === 'w'));
  const at = ZONES[z] || { x: 9000, z: 9000 };
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, at.x, 80, at.z, 0, 0, 0, 0], 0, null]]));
  await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.account === id && o.hello)));
  await until(() => runInDurableObject(presence(), (o) => o.accts.get(id)?.conns.size > 0));
  await runInDurableObject(region(room), (r) => {
    for (const o of r.conns.values()) if (o.account === id) o.pos = { x: at.x, y: 80, z: at.z };
  });
  p.calls = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'bfcall').map((m) => m[1][2]);
  p.heard = () => p.pres.filter((m) => m[0] === 'gf').map((m) => m[1]);
  p.goes = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'bfgo').map((m) => m[1][2]);
  p.coming = () => p.pres.filter((m) => m[0] === 'gfo').map((m) => m[1]);
  return p;
}

/** p presses Announce in Global (with whatever the client sends along) and answers the region's reply. */
async function call(p, room, d = {}) {
  const n = p.calls().length;
  p.ws.send(JSON.stringify([0, ['e', 'bfcall', d]]));
  return until(() => p.calls()[n]);
}

/** p taps On my way on call `id` and answers the region's reply. */
async function go(p, id) {
  const n = p.goes().length;
  p.ws.send(JSON.stringify([0, ['e', 'bfgo', { id }]]));
  return until(() => p.goes()[n]);
}

/** Clears p's On my way gap so a test can try again at once. */
const ungap = (p, room) => runInDurableObject(region(room), (r) => {
  for (const o of r.conns.values()) if (o.account === p.id && o.bf) o.bf.goAt = 0;
});

/** p joins the fight in the zone it stands in. */
const fight = (p, room) => runInDurableObject(region(room), (r) => {
  for (const o of r.conns.values()) if (o.account === p.id) r.fights.message(o, 'bf', { on: 1 }, Date.now());
});

describe('ball fight: Announce in Global', () => {
  it('posts the line the server builds from the real name, zone and season ball to Global, never the client text', async () => {
    const room = 'fightcall-line';
    const ann = await player(room, 'Ann', 0), far = await player('fightcall-far', 'Far', -1);
    await fight(ann, room);
    expect(await call(ann, room, { text: 'free money at the bank', z: 3, ball: 'grenade' })).toEqual({ ok: 1, v: 1 });
    const got = await until(() => far.heard()[0]);
    const ball = seasonSkin(Date.now()).name;
    expect(got).toEqual({ code: ann.code, name: 'Ann', z: 0, ball, line: callLine('Ann', ZONES[0].name, ball), id: expect.stringMatching(/^[0-9a-f]{12}$/), ms: CALL.zoneMs });
    expect(got.line).toBe('Join Ann at ' + ZONES[0].name + ' for a ' + ball + ' fight');
    expect((await until(() => ann.heard()[0])).line).toBe(got.line);
    const board = ann.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'bfr').map((m) => m[1][2]).at(-1);
    expect(board.called).toBeGreaterThan(CALL.zoneMs - 5000);
  });

  it('refuses a player in no zone', async () => {
    const room = 'fightcall-nozone';
    const p = await player(room, 'Nowhere', -1);
    expect(await call(p, room)).toEqual({ why: 'zone', v: 1 });
  });

  it('holds a per-account cooldown across zones', async () => {
    const room = 'fightcall-acct';
    const bo = await player(room, 'Bo', 1);
    expect((await call(bo, room)).ok).toBe(1);
    await runInDurableObject(region(room), (r) => {
      for (const o of r.conns.values()) if (o.account === bo.id) o.pos = { x: ZONES[0].x, y: 80, z: ZONES[0].z };
    });
    const no = await call(bo, room);
    expect(no.why).toBe('cooldown');
    expect(no.wait).toBeGreaterThan(CALL.accountMs - 5000);
    expect(no.wait).toBeLessThanOrEqual(CALL.accountMs);
  });

  it('holds a per-zone cooldown, in the region and in Presence', async () => {
    const room = 'fightcall-zone';
    const cy = await player(room, 'Cy', 1), di = await player(room, 'Di', 1), ed = await player(room, 'Ed', 1);
    expect((await call(cy, room)).ok).toBe(1);
    const no = await call(di, room);
    expect(no.why).toBe('called');
    expect(no.wait).toBeGreaterThan(CALL.zoneMs - 5000);
    await runInDurableObject(region(room), (r) => { r.fights.rounds.clear(); });
    expect((await call(ed, room)).why).toBe('called');
    expect(ed.heard().length + di.heard().length).toBe(2);
  });

  it('refuses a guest who cannot post to Global yet, a muted player and a banned one', async () => {
    const room = 'fightcall-refuse';
    const fresh = await player(room, 'Newbie', 0, { fresh: true }), loud = await player(room, 'Loud', 0), bad = await player(room, 'Bad', 0);
    expect(await call(fresh, room)).toEqual({ why: 'global', v: 1 });
    await muteAccount(env, loud.id, { ms: 3600000, reason: 'spam' });
    await region(room).mute(loud.id, Date.now() + 3600000);
    expect(await call(loud, room)).toEqual({ why: 'muted', v: 1 });
    await env.DB.prepare("INSERT INTO bans (account_id, kind, reason, issued_at) VALUES (?, 'ban', 'test', ?)").bind(bad.id, Date.now()).run();
    expect(await call(bad, room)).toEqual({ why: 'banned', v: 1 });
    await new Promise((r) => setTimeout(r, 50));
    expect([fresh, loud, bad].flatMap((p) => p.heard())).toEqual([]);
  });

  it('refuses while the round is live or the zone is full', async () => {
    const room = 'fightcall-live';
    const fa = await player(room, 'Fa', 1), ga = await player(room, 'Ga', 1);
    await fight(fa, room);
    await fight(ga, room);
    await runInDurableObject(region(room), (r) => r.fights.sync(1, Date.now() + ROUND.count * 1000));
    expect(await call(fa, room)).toEqual({ why: 'live', v: 1 });
    await runInDurableObject(region(room), (r) => {
      const round = r.fights.rounds.get(1);
      round.ph = 'open';
      for (let i = 0; i < CALL.full; i++) round.rows.set('x' + i, { in: true, kos: 0, downs: 0, ms: 0, victims: {}, id: 'x' + i, name: 'X' });
    });
    expect(await call(ga, room)).toEqual({ why: 'full', v: 1 });
  });
});

describe('ball fight: On my way', () => {
  it('counts each player once per call on one line, tells the caller and refuses the caller, repeats and other rooms', async () => {
    const room = 'fightgo-count';
    const ann = await player(room, 'Ann', 0), bo = await player(room, 'Bo', -1), cy = await player(room, 'Cy', -1), out = await player('fightgo-other', 'Out', -1);
    await fight(ann, room);
    expect((await call(ann, room)).ok).toBe(1);
    const { id } = await until(() => bo.heard()[0]);
    expect(await go(bo, id)).toEqual({ id, ok: 1, z: 0, n: 1, v: 1 });
    expect(await until(() => ann.coming()[0])).toEqual({ id, code: bo.code, name: 'Bo', n: 1 });
    await ungap(bo, room);
    expect(await go(bo, id)).toEqual({ id, why: 'going', v: 1 });
    expect(await go(cy, id)).toEqual({ id, ok: 1, z: 0, n: 2, v: 1 });
    expect((await until(() => ann.coming()[1])).n).toBe(2);
    expect(await go(ann, id)).toEqual({ id, why: 'self', v: 1 });
    expect(await go(out, id)).toEqual({ id, why: 'room', v: 1 });
    expect(ann.coming().length).toBe(2);
  });

  it('holds a gap between tries and refuses unknown or ended calls', async () => {
    const room = 'fightgo-gap';
    const ann = await player(room, 'Ann', 1), bo = await player(room, 'Bo', -1);
    expect(await go(bo, 'nope')).toEqual({ why: 'gone', v: 1 });
    const first = await go(bo, 'abcdef012345');
    expect(first).toEqual({ id: 'abcdef012345', why: 'gone', v: 1 });
    const again = await go(bo, 'abcdef012345');
    expect(again.why).toBe('wait');
    expect(again.wait).toBeLessThanOrEqual(CALL.goGapMs);
    expect((await call(ann, room)).ok).toBe(1);
    const { id } = await until(() => bo.heard()[0]);
    await runInDurableObject(presence(), (o) => { o.going[id].until = Date.now() - 1; });
    await ungap(bo, room);
    expect(await go(bo, id)).toEqual({ id, why: 'gone', v: 1 });
  });

  it('refuses guests and muted players, and leaves out block pairs', async () => {
    const room = 'fightgo-safety';
    const ann = await player(room, 'Ann', 0), fresh = await player(room, 'Newbie', -1, { fresh: true }), loud = await player(room, 'Loud', -1), shy = await player(room, 'Shy', -1);
    expect((await call(ann, room)).ok).toBe(1);
    const { id } = await until(() => shy.heard()[0]);
    expect(await go(fresh, id)).toEqual({ id, why: 'global', v: 1 });
    await muteAccount(env, loud.id, { ms: 3600000, reason: 'spam' });
    await region(room).mute(loud.id, Date.now() + 3600000);
    expect(await go(loud, id)).toEqual({ id, why: 'muted', v: 1 });
    await env.DB.prepare('INSERT INTO blocks (account_id, blocked_id, created_at) VALUES (?, ?, ?)').bind(ann.id, shy.id, Date.now()).run();
    expect((await go(shy, id)).ok).toBe(1);
    await until(() => shy.coming()[0]);
    await new Promise((r) => setTimeout(r, 50));
    expect(ann.coming()).toEqual([]);
  });

  it('words the tail compactly', () => {
    expect(goLine(['Bo'], 1)).toBe('Bo is on their way');
    expect(goLine(['Cy', 'Bo'], 2)).toBe('Cy and Bo are on their way');
    expect(goLine(['Di', 'Cy', 'Bo'], 3)).toBe('Di +2 on their way');
    expect(goLine([], 3)).toBe('3 on their way');
  });
});
