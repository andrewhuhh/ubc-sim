import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { levelsOf } from '../standing.js';
import { SESSION_COOKIE, RT, PRESENCE, regionName } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));

/** Gives an account `xp` activity XP (a multiple of 12, a courier credit each) (level 1 + xp / 120), and with `back` a revealed Transcript (accounts.returned_at). */
const standing = async (id, xp, back) => {
  const rows = Array.from({ length: xp / 12 }, (_, i) => env.DB.prepare("INSERT INTO activity_xp (account_id, source, receipt, day, xp) VALUES (?, 'courier', ?, '2026-12-08', 12)").bind(id, crypto.randomUUID() + i));
  if (rows.length) await env.DB.batch(rows);
  if (back) await env.DB.prepare('UPDATE accounts SET returned_at = ? WHERE id = ?').bind(Date.now(), id).run();
};

/** A player at (x, z) in `room` with a region socket and a presence socket, whose account has `xp` and, when `back`, a revealed Transcript before it connects. */
async function player(room, name, x, { xp = 0, back = false, hello = {} } = {}) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await established(id);
  await standing(id, xp, back);
  await c.call('PUT', '/api/profile', { body: { name } });
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { ...head.headers, 'X-Level': '99' } }), env)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { ...head.headers, 'X-Level': '99' } }), env)).webSocket;
  const p = { c, id, code, name, text: [], pres: [] };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  pws.addEventListener('message', (e) => p.pres.push(JSON.parse(e.data)));
  p.welcome = await until(() => p.text.find((m) => m[0] === 'w'));
  p.tid = p.welcome[1];
  p.say = (text, scope, ...extra) => ws.send(JSON.stringify([0, ['e', 'chat', text, scope, ...extra]]));
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee', level: 99 }, [0, x, 1, 0, 0, 0, 0, 0], 0, null, undefined, 99]]));
  return p;
}

const sawBy = (p, other) => until(() => p.text.find((m) => m[0] === '+' && m[1] === other.tid));
const lineFrom = (p, text) => p.text.find((m) => m[1]?.[1] === 'chat' && m[1][2] === text);

describe('levelsOf', () => {
  it('answers a level only for an account with XP and a revealed Transcript', async () => {
    const mk = async () => (await client(ORIGIN).call('POST', '/api/session')).data.account.id;
    const [a, b, c, d] = [await mk(), await mk(), await mk(), await mk()];
    await standing(a, 250, true);
    await standing(b, 250, false);
    await standing(c, 0, true);
    await standing(d, 108, true);
    const levels = await levelsOf(env, [a, b, c, d]);
    expect([...levels.values()]).toEqual([3, 0, 0, 1]);
  });

  it('reads more accounts than one query takes', async () => {
    const ids = Array.from({ length: 70 }, () => crypto.randomUUID());
    expect((await levelsOf(env, ids)).size).toBe(70);
  });
});

describe('player levels on the wire', () => {
  it('tells a revealed player its own level at the welcome, and a hidden one nothing', async () => {
    const a = await player('level-w', 'Ann', 0, { xp: 360, back: true }), b = await player('level-w', 'Bo', 5, { xp: 360 }), c = await player('level-w', 'Cy', 6, { back: true });
    expect(a.welcome).toEqual(['w', a.tid, 4]);
    expect(b.welcome).toEqual(['w', b.tid]);
    expect(c.welcome).toEqual(['w', c.tid]);
  });

  it('sends the level in the view of a nearby player and in its local chat, and nothing for a player with none', async () => {
    const a = await player('level-near', 'Ann', 0, { xp: 600, back: true }), b = await player('level-near', 'Bo', 5), n = await player('level-near', 'New', 6, { xp: 600 });
    const seen = await sawBy(b, a);
    expect(seen[4]).toBe(a.code);
    expect(seen[5]).toBe(6);
    expect((await sawBy(a, b)).length).toBe(5);
    expect((await sawBy(a, n)).length).toBe(5);
    a.say('hi there', 'local');
    b.say('hi back', 'local');
    n.say('hi from new', 'local');
    expect((await until(() => lineFrom(b, 'hi there')))[2]).toEqual([expect.any(String), 'Ann', a.code, 6]);
    expect((await until(() => lineFrom(a, 'hi back')))[2]).toEqual([expect.any(String), 'Bo', b.code]);
    expect((await until(() => lineFrom(a, 'hi from new')))[2]).toEqual([expect.any(String), 'New', n.code]);
  });

  it('puts the level in a global line and leaves it out for a player with none', async () => {
    const a = await player('level-g1', 'Ann', 0, { xp: 240, back: true }), b = await player('level-g2', 'Bo', 900), c = await player('level-g3', 'Cy', 800, { xp: 240 });
    a.say('hello all', 'global');
    expect((await until(() => b.pres.find((m) => m[0] === 'g' && m[2] === 'hello all')))[1]).toEqual([a.code, 'Ann', 3]);
    c.say('quiet one', 'global');
    expect((await until(() => b.pres.find((m) => m[0] === 'g' && m[2] === 'quiet one')))[1]).toEqual([c.code, 'Cy']);
  });

  it('takes the level from the account alone: a client claiming one in its hello, headers or chat gains nothing', async () => {
    const room = 'level-spoof';
    const liar = await player(room, 'Liar', 0), watcher = await player(room, 'Watch', 5);
    expect(liar.welcome).toEqual(['w', liar.tid]);
    await sawBy(watcher, liar);
    expect(watcher.text.find((m) => m[0] === '+' && m[1] === liar.tid).length).toBe(5);
    liar.say('level 99 here', 'local', 99, 99);
    liar.say('and global', 'global', 99, 99);
    expect((await until(() => lineFrom(watcher, 'level 99 here')))[2]).toEqual([expect.any(String), 'Liar', liar.code]);
    expect((await until(() => watcher.pres.find((m) => m[0] === 'g' && m[2] === 'and global')))[1]).toEqual([liar.code, 'Liar']);
  });

  it('tells the viewers and the player when a level changes, and the new level reaches later lines', async () => {
    const room = 'level-live';
    const a = await player(room, 'Ann', 0, { xp: 120, back: true }), b = await player(room, 'Bo', 5);
    await sawBy(b, a);
    expect(b.text.find((m) => m[0] === '+' && m[1] === a.tid)[5]).toBe(2);
    await standing(a.id, 360);
    await region(room).refreshLevels([a.id]);
    expect(await until(() => b.text.find((m) => m[0] === 'l' && m[1] === a.tid))).toEqual(['l', a.tid, 5]);
    expect(await until(() => a.text.find((m) => m[0] === 'l' && m[1] === a.tid))).toEqual(['l', a.tid, 5]);
    a.say('leveled', 'local');
    expect((await until(() => lineFrom(b, 'leveled')))[2][3]).toBe(5);
    const before = b.text.length;
    await region(room).refreshLevels([a.id]);
    await sleep(100);
    expect(b.text.slice(before).filter((m) => m[0] === 'l')).toEqual([]);
  });

  it('reveals a level once the account comes back into play', async () => {
    const room = 'level-reveal';
    const a = await player(room, 'Ann', 0, { xp: 240 }), b = await player(room, 'Bo', 5);
    await sawBy(b, a);
    expect(b.text.find((m) => m[0] === '+' && m[1] === a.tid).length).toBe(5);
    await standing(a.id, 0, true);
    await region(room).refreshLevels([a.id]);
    expect(await until(() => b.text.find((m) => m[0] === 'l' && m[1] === a.tid))).toEqual(['l', a.tid, 3]);
  });
});
