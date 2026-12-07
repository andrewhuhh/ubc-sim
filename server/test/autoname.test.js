import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, NAME_MAX, placeholderName } from '../../src/net/protocol.js';
import { ADJECTIVES, NOUNS, generatedName } from '../../src/net/autoname.js';
import { nameVerdict } from '../../src/net/namefilter.js';
import { ensureName } from '../names.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 4000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roster = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'roster').map((m) => m[1][2]);
const newRoom = () => 'test-' + crypto.randomUUID().slice(0, 8);
const row = (id) => env.DB.prepare('SELECT name, name_draft, name_changes FROM accounts WHERE id = ?').bind(id).first();

/** A guest account that never picked a name (accounts.name IS NULL). */
async function nameless() {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account;
  expect(account.name).toBe(null);
  return { c, account: account.id };
}

async function enter(g, room, x = 0) {
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + g.c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', 'id-' + g.account.slice(0, 8), '', { top: 'tee' }, [0, x, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
  return p;
}

async function watcher(room) {
  const g = await nameless();
  await env.DB.prepare('UPDATE inbound SET entered_at = 1 WHERE account_id = ?').bind(g.account).run();
  const w = await enter(g, room);
  await sleep(2200);
  w.text.length = 0;
  return w;
}

describe('generated names', () => {
  it('are never Player, always fit NAME_MAX and pass the name filter', () => {
    for (const a of ADJECTIVES) for (const n of NOUNS) {
      const name = a + ' ' + n + ' 99';
      expect([...name].length, name).toBeLessThanOrEqual(NAME_MAX);
      expect(nameVerdict(name), name).toBe(null);
    }
    for (let i = 0; i < 200; i++) for (const k of [0, 1, 2, 5]) {
      const name = generatedName('seed' + i, k);
      expect(placeholderName(name)).toBe(false);
      expect(name).toBe(generatedName('seed' + i, k));
    }
  });
});

describe('nameless accounts', () => {
  it('get a generated draft name on world entry, which the join and first-time lines carry', async () => {
    const room = newRoom();
    const w = await watcher(room);
    const g = await nameless();
    const p = await enter(g, room, 300);
    const news = await until(() => roster(w)[0], 4000);
    const stored = await row(g.account);
    expect(stored.name).toBe(generatedName(g.account));
    expect(stored.name_draft).toBe(1);
    expect(news.join.names[0][0]).toBe(stored.name);
    expect(news.first.names[0][0]).toBe(stored.name);
    for (const side of [news.join, news.first]) for (const [n] of side.names) expect(placeholderName(n)).toBe(false);
    expect((await g.c.call('POST', '/api/session')).data.account).toMatchObject({ name: stored.name, draft: true, renameAt: 0 });
    for (const s of [w, p]) s.ws.close(1000);
  }, 20000);

  it('keeps the generated name on a reconnect, and lets the player replace it for free', async () => {
    const g = await nameless();
    const room = newRoom();
    const p = await enter(g, room);
    const first = (await row(g.account)).name;
    p.ws.close(1000);
    const again = await enter(g, room);
    expect((await row(g.account)).name).toBe(first);
    again.ws.close(1000);
    const picked = await g.c.call('PUT', '/api/profile', { body: { name: 'Mina' } });
    expect(picked.status).toBe(200);
    expect(picked.data.account.draft).toBeUndefined();
    expect(await row(g.account)).toMatchObject({ name: 'Mina', name_draft: 0, name_changes: 0 });
  }, 20000);

  it('skips a generated name another account already holds', async () => {
    const g = await nameless(), other = await nameless();
    const taken = generatedName(g.account);
    await env.DB.prepare('UPDATE accounts SET name = ? WHERE id = ?').bind(taken.toUpperCase(), other.account).run();
    const name = await ensureName(env, g.account, null);
    expect(name).toBe(generatedName(g.account, 1));
    expect((await row(g.account)).name).toBe(name);
    expect(await ensureName(env, g.account, name)).toBe(name);
  });
});

describe('draft names from the onboarding', () => {
  it('saves the pick before the player starts, so world entry already carries it, and confirms it at start', async () => {
    const room = newRoom();
    const w = await watcher(room);
    const g = await nameless();
    const draft = await g.c.call('PUT', '/api/profile', { body: { name: 'Juno', draft: true } });
    expect(draft.status).toBe(200);
    expect(draft.data.account).toMatchObject({ name: 'Juno', draft: true, renameAt: 0 });
    for (const n of ['Juno Lee', 'Jun', 'Juno']) expect((await g.c.call('PUT', '/api/profile', { body: { name: n, draft: true } })).status).toBe(200);
    expect(await row(g.account)).toMatchObject({ name: 'Juno', name_draft: 1, name_changes: 0 });

    const p = await enter(g, room, 300);
    const news = await until(() => roster(w)[0], 4000);
    expect(news.first.names[0][0]).toBe('Juno');
    expect(news.join.names[0][0]).toBe('Juno');

    const start = await g.c.call('PUT', '/api/profile', { body: { name: 'Juno', look: { top: 'tee' } } });
    expect(start.status).toBe(200);
    expect(start.data.account.draft).toBeUndefined();
    expect(await row(g.account)).toMatchObject({ name: 'Juno', name_draft: 0, name_changes: 0 });
    expect((await g.c.call('PUT', '/api/profile', { body: { name: 'Juno B', draft: true } })).status).toBe(200);
    expect(await row(g.account)).toMatchObject({ name: 'Juno B', name_draft: 0, name_changes: 1 });
    for (const s of [w, p]) s.ws.close(1000);
  }, 20000);
});
