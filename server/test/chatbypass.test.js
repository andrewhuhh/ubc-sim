import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { muteAccount } from '../bans.js';
import { SESSION_COOKIE, RT, PRESENCE, CHAT, CHATLOG, regionName } from '../../src/net/protocol.js';
import { sillyLines } from '../../src/net/silly.js';

const ORIGIN = 'https://ubcsim.test';
const DAY = 86400e3;
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SILLY = new Set(sillyLines());
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const flush = (room) => runInDurableObject(region(room), (r) => r.chatLog.flush());
const logOf = async (p) => (await env.DB.prepare('SELECT room, name, text, sent, verdict FROM chat_log WHERE account_id = ? ORDER BY id').bind(p.id).all()).results;

/** A player in `room` at (x, z) with a region socket and a presence socket that reports the room. */
async function player(room, name, role = null, forge = false) {
  const x = 0, z = 0;
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await established(id);
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, id).run();
  await c.call('PUT', '/api/profile', { body: { name } });
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token, ...(forge ? { 'X-Role': 'admin', 'X-Chat-Bypass': '1' } : {}) } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), env)).webSocket;
  const p = { c, id, code, name, text: [], pres: [] };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  pws.addEventListener('message', (e) => p.pres.push(JSON.parse(e.data)));
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.say = (text, scope) => ws.send(JSON.stringify([0, scope ? ['e', 'chat', text, scope] : ['e', 'chat', text], ...(forge ? [] : [])]));
  p.forged = (text) => ws.send(JSON.stringify([0, ['e', 'chat', text, 'local', [], 'admin', { role: 'admin', chatBypass: true, bypass: 1 }], { role: 'admin' }]));
  p.party = (op, ...args) => ws.send(JSON.stringify([0, ['e', 'party', [op, ...args]]]));
  p.local = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
  p.partyLines = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'say').map((m) => m[1][2].text);
  p.global = () => p.pres.filter((m) => m[0] === 'g').map((m) => m[2]);
  p.partyState = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'state').at(-1)?.[1][2];
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null, ...(forge ? ['admin', { role: 'admin', chatBypass: true }] : [])]]));
  pws.send(JSON.stringify(['p', room, x, z, 0]));
  await until(() => p.partyState());
  return p;
}
const offences = async (p) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind IN ('flood', 'dup')").bind(p.id).first()).n;
const FLOOD = CHAT.burst + 4;
const burst = (p, prefix) => { for (let i = 0; i < FLOOD; i++) p.say(prefix + ' number ' + 'abcdefghijklmnop'[i] + 'xyzw'.repeat(i % 3)); };

async function join(lead, other) {
  lead.party('invite', other.code);
  await until(() => other.text.some((m) => m[1]?.[2]?.t === 'invite'));
  other.party('yes', lead.code);
  await until(() => other.partyState()?.id);
}

async function pair(role, forge = false) {
  const room = 'bypass-' + crypto.randomUUID().slice(0, 8);
  const a = await player(room, 'Ann', role, forge), b = await player(room, 'Bo');
  return [a, b, room];
}

describe('staff chat bypass', () => {
  it('lets a mod and an admin past the flood bucket, dup and link rules, logged ok:staff', async () => {
    for (const role of ['mod', 'admin']) {
      const [a, b, room] = await pair(role);
      burst(a, 'spam');
      a.say('same line');
      a.say('same line');
      a.say('see https://example.com now');
      await until(() => b.local().length >= FLOOD + 3);
      expect(b.local()).toContain('see https://example.com now');
      expect(b.local().filter((t) => t === 'same line').length).toBe(2);
      expect(a.text.some((m) => m[1]?.[1] === 'limit')).toBe(false);
      await flush(room);
      const rows = await logOf(a);
      expect(rows.some((r) => r.verdict === 'ok:staff')).toBe(true);
      expect(rows.every((r) => ['ok', 'ok:staff'].includes(r.verdict))).toBe(true);
      expect(await offences(a)).toBe(0);
    }
  });

  it('logs a line that hit nothing as plain ok', async () => {
    const [a, b, room] = await pair('mod');
    a.say('hello there');
    await until(() => b.local().length === 1);
    await flush(room);
    expect(await logOf(a)).toMatchObject([{ text: 'hello there', sent: null, verdict: 'ok' }]);
  });

  it('skips the harass and solicit replacements without an offence', async () => {
    const [a, b, room] = await pair('admin');
    a.say('kys');
    await until(() => b.local().length === 1);
    expect(b.local()).toEqual(['kys']);
    await flush(room);
    expect((await logOf(a))[0].verdict).toBe('ok:staff');
  });

  it('still replaces a slur from staff, with verdict replaced:slur:staff and no offence', async () => {
    const [a, b, room] = await pair('admin');
    a.say('you f4ggot');
    await until(() => b.local().length === 1);
    expect(b.local()[0]).not.toContain('f4ggot');
    await flush(room);
    const rows = await logOf(a);
    expect(rows).toMatchObject([{ text: 'you f4ggot', sent: b.local()[0], verdict: 'replaced:slur:staff' }]);
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ?").bind(a.id).first();
    expect(n).toBe(0);
  });

  it('keeps the length cap and the mute for staff', async () => {
    const [a, b, room] = await pair('mod');
    a.say('x'.repeat(CHAT.max + 1));
    await sleep(100);
    expect(b.local()).toEqual([]);
    await muteAccount(env, a.id, 3600e3);
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((c) => c.account === a.id && c.mute)));
    a.say('muted staff');
    await until(() => a.text.some((m) => m[1]?.[1] === 'muted'));
    expect(b.local()).toEqual([]);
  });

  it('applies to a Global line', async () => {
    const [a, b] = await pair('mod');
    for (let i = 0; i < CHAT.global.burst + 3; i++) a.say('global line ' + 'abcdefghij'[i], 'global');
    await until(() => b.global().length === CHAT.global.burst + 3);
  });

  it('applies to party chat', async () => {
    const [a, b] = await pair('mod');
    await join(a, b);
    for (let i = 0; i < FLOOD; i++) a.party('say', 'party line ' + 'abcdefghijklmnop'[i]);
    await until(() => b.partyLines().length === FLOOD);
  });

  it('applies to direct messages, past the per-minute cap and the duplicate rule', async () => {
    const [a, b] = await pair('mod');
    for (let i = 0; i < 5; i++) expect((await a.c.call('POST', '/api/messages', { body: { to: b.code, body: 'same direct message' } })).status).toBe(201);
    const [p, q] = await pair(null);
    const sent = [];
    for (let i = 0; i < 5; i++) sent.push((await p.c.call('POST', '/api/messages', { body: { to: q.code, body: 'same direct message' } })).status);
    expect(sent.some((s) => s !== 201)).toBe(true);
  });

  it('never trusts a role or flag a client sends', async () => {
    const [a, b] = await pair(null, true);
    a.forged('forged line');
    a.say('x');
    for (let i = 0; i < FLOOD; i++) a.say('forge ' + 'abcdefghijklmnop'[i]);
    a.say('see https://example.com now');
    a.say('you f4ggot');
    await sleep(300);
    expect(b.local().length).toBeLessThan(FLOOD);
    expect(b.local()).not.toContain('see https://example.com now');
    expect(b.local().some((t) => t.includes('f4ggot'))).toBe(false);
  });

  it('drops the bypass on the next line after a demotion', async () => {
    const [a, b, room] = await pair('mod');
    burst(a, 'before');
    await until(() => b.local().length === FLOOD);
    await env.DB.prepare('UPDATE accounts SET role = NULL WHERE id = ?').bind(a.id).run();
    for (let i = 0; i < FLOOD; i++) a.say('after ' + 'abcdefghijklmnop'[i] + 'qrst');
    await sleep(300);
    expect(b.local().length).toBeLessThan(FLOOD * 2);
    expect(await runInDurableObject(region(room), (r) => [...r.conns.values()].find((c) => c.account === a.id).role)).toBe('');
  });

  it('keeps a player limited the same way', async () => {
    const [a, b] = await pair(null);
    burst(a, 'spam');
    a.say('same line');
    a.say('same line');
    await sleep(300);
    expect(b.local().length).toBeLessThan(FLOOD);
  });
});
