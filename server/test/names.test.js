import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, RACE } from '../../src/net/protocol.js';
import { LOOP } from './racecourses.js';
import { blockedName, displayName, renameAt, RENAME } from '../names.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 4000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

async function guest() {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  c.rename = (name) => c.call('PUT', '/api/profile', { body: { name } });
  return c;
}

/** Moves the account's sign-up and last name change ms into the past. */
const age = (id, ms) => env.DB.prepare('UPDATE accounts SET created_at = created_at - ?, name_changed_at = name_changed_at - ? WHERE id = ?').bind(ms, ms, id).run();

describe('name filter', () => {
  it('catches swear words and slurs through case, spacing, punctuation, leetspeak, look-alikes and repeated letters', () => {
    for (const name of ['fuck', 'FuCk', 'F U C K', 'f.u.c.k', 'f_u_c_k', 'fuuuuck', 'f*ck', '\uff46\uff55\uff43\uff4b', 'sh1t', '5h!t', '$hit', '@ss', 'a$$', 'd1ck', 'Big C0ck', 'n1gg3r',
      'n i g g a', 's1ut', 'bitchboy', 'c u n t', 'motherfucker', 'f\u0430ggot', 'r3tard', 'Dick', 'kkk']) expect(blockedName(name), name).toBe(true);
  });

  it('leaves ordinary words, names and UBC places alone', () => {
    for (const name of ['Scunthorpe', 'Cassidy', 'Dickson', 'Shiitake', 'Hancock', 'Cockburn', 'Sexsmith', 'Essex', 'Class Act', 'Grape', 'Title', 'Analysis', 'Therapist',
      'Fukuoka', 'Swanky', 'Penistone', 'Massey', 'Bass Lake', 'Nazir', 'Hitchcock', 'Cumberland', 'Assiniboine', 'Fu Wei', 'Wreck Beach', 'Totem Park', 'Place Vanier',
      'Thunderbird', 'Musqueam', 'Nitobe', 'Buchanan', 'Koerner', 'Wesbrook', 'Pacific Spirit', 'Player 1']) expect(blockedName(name), name).toBe(false);
  });

  it('trims, collapses spaces and strips control and zero-width characters, and holds names to 1-18 characters', () => {
    expect(displayName('  Ann \t  Lee ')).toBe('Ann Lee');
    expect(displayName('A\u200bn\u200dn\u0007\u202e')).toBe('Ann');
    expect(displayName('<b>Bo</b>')).toBe('bBo/b');
    expect(displayName('\u200b \u200b')).toBe(null);
    expect(displayName('x'.repeat(18))).toBe('x'.repeat(18));
    expect(displayName('x'.repeat(19))).toBe(null);
    expect(displayName(42)).toBe(null);
  });
});

describe('name cooldown', () => {
  it('makes the first name and one change within 10 minutes of sign-up free, then waits an hour between changes', async () => {
    const c = await guest();
    expect((await c.call('POST', '/api/session')).data.account.renameAt).toBe(0);
    expect((await c.rename('Ann')).status).toBe(200);
    const fixed = await c.rename('Annie');
    expect(fixed.status).toBe(200);
    expect(fixed.data.account.name).toBe('Annie');
    const at = fixed.data.account.renameAt;
    expect(at - Date.now()).toBeGreaterThan(RENAME.cooldown - 5000);
    const third = await c.rename('Anna');
    expect(third.status).toBe(429);
    expect(third.data).toEqual({ error: 'name_cooldown', retryAt: at });
    expect((await c.rename(' Annie ')).status).toBe(200);
    await age(c.id, RENAME.cooldown + 1000);
    expect((await c.rename('Anna')).status).toBe(200);
    expect((await c.rename('Anne')).status).toBe(429);
  });

  it('starts the cooldown from the first name once the sign-up grace is over', async () => {
    const c = await guest();
    await c.rename('Bo');
    await age(c.id, RENAME.grace + 1000);
    const r = await c.rename('Bob');
    expect(r.status).toBe(429);
    expect(r.data.retryAt).toBeGreaterThan(Date.now() + RENAME.cooldown - RENAME.grace - 5000);
  });

  it('lets an account named before cooldowns existed change at any time, once', () => {
    const now = Date.now();
    expect(renameAt({ name: 'Old', created_at: now - 86400000, name_changed_at: null, name_changes: 0 }, now)).toBe(0);
    expect(renameAt({ name: 'Old', created_at: now - 86400000, name_changed_at: now - 1000, name_changes: 1 }, now)).toBe(now - 1000 + RENAME.cooldown);
  });

  it('refuses a filtered or empty name with its own error and never starts the cooldown', async () => {
    const c = await guest();
    await c.rename('Cy');
    expect(await c.rename('5h1t head').then((r) => [r.status, r.data.error])).toEqual([400, 'name_blocked']);
    expect(await c.rename(' \u200b ').then((r) => [r.status, r.data.error])).toEqual([400, 'bad_name']);
    expect(await c.rename('x'.repeat(19)).then((r) => [r.status, r.data.error])).toEqual([400, 'bad_name']);
    expect((await c.call('PUT', '/api/profile', { body: { name: 'fuck', look: { hair: 'bun' } } })).status).toBe(400);
    expect((await c.call('POST', '/api/session')).data.account).toMatchObject({ name: 'Cy', look: null });
    expect((await c.rename('Cyrus')).status).toBe(200);
  });

  it("refuses the stand-in 'Player' and lets an account stuck with it pick a real name at once", async () => {
    const c = await guest();
    expect(await c.rename(' player ').then((r) => [r.status, r.data.error])).toEqual([400, 'name_blocked']);
    expect((await c.call('PUT', '/api/profile', { body: { name: 'Player', dry: true } })).data.error).toBe('name_blocked');
    expect((await c.rename('Player 1')).status).toBe(200);
    const now = Date.now();
    expect(renameAt({ name: 'Player', created_at: now - 86400000, name_changed_at: now - 1000, name_changes: 3 }, now)).toBe(0);
  });

  it('checks a name without saving it on a dry run', async () => {
    const c = await guest();
    expect((await c.call('PUT', '/api/profile', { body: { name: ' Eve  Lee ', dry: true } })).data).toEqual({ name: 'Eve Lee' });
    expect((await c.call('PUT', '/api/profile', { body: { name: 'sh1t', dry: true } })).data.error).toBe('name_blocked');
    expect((await c.call('POST', '/api/session')).data.account.name).toBe(null);
  });

  it('saves a look on its own without touching the name or the cooldown', async () => {
    const c = await guest();
    await c.rename('Di');
    await c.rename('Dee');
    const r = await c.call('PUT', '/api/profile', { body: { look: { hair: 'bun' } } });
    expect(r.status).toBe(200);
    expect(r.data.account).toMatchObject({ name: 'Dee', look: { hair: 'bun' } });
  });
});

describe('server-side names', () => {
  it("shows the region the account's stored name, whatever the hello says, and picks up a rename", async () => {
    const room = 'names-' + crypto.randomUUID().slice(0, 8);
    const join = async (stored, claimed, x) => {
      const c = await guest();
      await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(c.id + '@test.ubc', c.id).run();
      await c.rename(stored);
      const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token, 'X-Name': 'Header' } }), env);
      const ws = res.webSocket;
      const p = { c, ws, text: [] };
      ws.accept();
      ws.addEventListener('message', (e) => typeof e.data === 'string' && p.text.push(JSON.parse(e.data)));
      p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
      p.hello = (name) => ws.send(JSON.stringify([0, ['h', 'id-' + stored, name, { top: 'tee' }, [0, x, 1, 0, 0, 0, 0, 0], 0, null]]));
      p.hello(claimed);
      return p;
    };
    const a = await join('Ann', 'Mallory', 0);
    const b = await join('Bo', 'Bo', 10);
    expect((await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid)))[2][2]).toBe('Ann');
    a.ws.send(JSON.stringify([0, ['e', 'chat', 'hi']]));
    expect((await until(() => b.text.find((m) => m[1]?.[2] === 'hi')))[2].slice(0, 2)).toEqual(['id-Ann', 'Ann']);

    a.hello('Eve');
    await new Promise((r) => setTimeout(r, 150));
    expect(b.text.some((m) => m[0] === a.tid && m[1]?.[0] === 'h' && m[1][2] !== 'Ann')).toBe(false);
    expect((await a.c.rename('Annika')).status).toBe(200);
    a.hello('Annika');
    await until(() => b.text.find((m) => m[0] === a.tid && m[1]?.[0] === 'h' && m[1][2] === 'Annika'));
    a.ws.send(JSON.stringify([0, ['e', 'chat', 'again']]));
    expect((await until(() => b.text.find((m) => m[1]?.[2] === 'again')))[2].slice(0, 2)).toEqual(['id-Ann', 'Annika']);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it("lists a racer under the account's stored name, not a client X-Name", async () => {
    const c = await guest();
    await c.rename('Racer Ann');
    const room = 'names-' + crypto.randomUUID().slice(0, 8);
    const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=' + room + '&route=' + LOOP.id + '&pid=p1', { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token, 'X-Name': 'Mallory' } }), env);
    expect(res.status).toBe(101);
    const ws = res.webSocket, msgs = [];
    ws.accept();
    ws.addEventListener('message', (e) => msgs.push(JSON.parse(e.data)));
    const lobby = await until(() => msgs.find((m) => m[0] === 'lobby'));
    expect(lobby[1].members.map((m) => m[1])).toEqual(['Racer Ann']);
    ws.close(1000);
  });
});
