import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, CHAT, CHAT_GUARD, regionName } from '../../src/net/protocol.js';
import { hasLink, sameKey } from '../../src/net/chatfilter.js';
import { isVpn } from '../vpn.js';

const NORD = { asn: 207137, asOrganization: 'Packethub S.A.' };

/** A guest whose every request comes through NordVPN (request.cf), past the ordinary new-player window but inside the VPN one unless aged further. */
async function vpnAccount(name, age = 0) {
  const jar = { token: null };
  const call = async (method, path, body) => {
    const h = new Headers({ 'CF-Connecting-IP': '203.0.113.' + (1 + Math.floor(Math.random() * 250)), 'X-UBCSim-Protocol': '2' });
    if (jar.token) h.set('Cookie', SESSION_COOKIE + '=' + jar.token);
    if (body !== undefined) h.set('Content-Type', 'application/json');
    const res = await worker.fetch(new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cf: NORD }), env);
    const set = res.headers.get('Set-Cookie');
    if (set) jar.token = new RegExp(SESSION_COOKIE + '=([^;]*)').exec(set)[1] || null;
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const c = { jar, call };
  const s = await call('POST', '/api/session');
  c.id = s.data.account.id;
  c.open = s.data.account.chatOpenAt;
  if (age) await env.DB.prepare('UPDATE accounts SET created_at = created_at - ? WHERE id = ?').bind(age, c.id).run();
  await call('PUT', '/api/profile', { name });
  c.code = (await call('GET', '/api/friends')).data.code;
  return c;
}

const ORIGIN = 'https://ubcsim.test';
const { fresh } = CHAT_GUARD;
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

/** A guest with a name and friend code: new (inside the fresh window), old (past it) or signed in (an email, made just now). */
async function account(name, kind = 'new') {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (kind === 'old') await established(c.id);
  if (kind === 'signed') await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(c.id + '@test.ubc', c.id).run();
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

async function player(room, name, kind) {
  const c = typeof kind === 'object' ? kind : await account(name, kind);
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, c, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  p.say = (text) => ws.send(JSON.stringify([0, ['e', 'chat', text]]));
  p.limits = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'limit').map((m) => m[1][2]);
  p.heard = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  return p;
}

async function room(kind) {
  const name = 'guard-' + crypto.randomUUID().slice(0, 8);
  const a = await player(name, 'Ann', kind), b = await player(name, 'Bo', 'old');
  await until(() => runInDurableObject(region(name), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
  return [a, b, name];
}

async function presenceAt(c, x, z) {
  const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  ws.accept();
  ws.send(JSON.stringify(['p', 'world', x, z, 0]));
  return ws;
}

const dm = (from, to, body) => from.call('POST', '/api/messages', { body: { to: to.code, body } });

describe('link and repeat matching', () => {
  it('finds links however they are spelled', () => {
    for (const t of ['https://x.io', 'go to www.something', 'discord.gg/abc', 'ubcsim dot com', 'free(.)xyz', 'example [dot] net', 'SITE.COM']) expect(hasLink(t), t).toBe(true);
    for (const t of ['2.5 hours', 'e.g. this', 'i like it. me too', 'Mr. Smith', 'dot me', 'see you at 3.30', 'lol.', 'ok.so']) expect(hasLink(t), t).toBe(false);
  });

  it('compares repeats without case, spacing or punctuation', () => {
    expect(sameKey('Hello,  WORLD!!')).toBe(sameKey('hello world'));
    expect(sameKey('héllo')).toBe('hello');
  });
});

describe('new-player window', () => {
  it('tells the client when its limits end, and nothing once signed in', async () => {
    const before = Date.now();
    const a = client(ORIGIN);
    const open = (await a.call('POST', '/api/session')).data.account.chatOpenAt;
    expect(open).toBeGreaterThanOrEqual(before + fresh.ms);
    expect(open).toBeLessThanOrEqual(Date.now() + fresh.ms);
    const s = await account('Sig', 'signed');
    expect((await s.call('POST', '/api/session')).data.account.chatOpenAt).toBe(0);
  });
});

describe('room chat limits', () => {
  it('holds a new player to one line per slow window', async () => {
    const [a, b] = await room('new');
    a.say('hello');
    a.say('there');
    await until(() => a.limits().length);
    await sleep(100);
    expect(b.heard()).toEqual(['hello']);
    expect(a.limits()[0].why).toBe('slow');
    expect(a.limits()[0].wait).toBeGreaterThan(0);
    expect(a.limits()[0].wait).toBeLessThanOrEqual(fresh.slow);
    expect(b.text.some((m) => m[1]?.[1] === 'limit')).toBe(false);
  });

  it('drops a new player\'s long lines and links', async () => {
    const [a, b] = await room('new');
    a.say('x'.repeat(fresh.max + 1));
    await until(() => a.limits().length === 1);
    expect(a.limits()[0].why).toBe('long');
    const [c, d] = await room('new');
    c.say('join me at ubcsim dot com');
    await until(() => c.limits().length === 1);
    expect(c.limits()[0].why).toBe('link');
    await sleep(100);
    expect(b.heard()).toEqual([]);
    expect(d.heard()).toEqual([]);
  });

  it('lets signed-in and established players chat freely', async () => {
    for (const kind of ['signed', 'old']) {
      const [a, b] = await room(kind);
      a.say('see example.com');
      a.say('x'.repeat(fresh.max + 1));
      await until(() => b.heard().length === 2);
      expect(a.limits()).toEqual([]);
    }
  });

  it('drops a repeated line from anyone', async () => {
    const [a, b] = await room('old');
    a.say('buy my stuff');
    a.say('BUY my stuff!!');
    a.say('something else');
    await until(() => b.heard().length === 2);
    await sleep(100);
    expect(b.heard()).toEqual(['buy my stuff', 'something else']);
    expect(a.limits()).toEqual([{ why: 'dup' }]);
  });

  it('drops a Global line from the 4th near-identical one in 10 minutes, as a flood offence', async () => {
    const [a, , name] = await room('old');
    const { repeat } = CHAT_GUARD;
    const lines = ['who horny posting in da chat', 'Who horny posting in da chat!', 'who horny posting in the chat', 'WHO HORNY posting in da chat', 'who horny posting in da chat'];
    const seen = await runInDurableObject(region(name), (r) => {
      const c = [...r.conns.values()].find((o) => o.account === a.c.id), t = r.talker(c, 0);
      return lines.map((l, i) => r.limit(c, t, l, i * 100e3, 'global')?.why ?? null).concat(r.limit(c, t, lines[0], 700e3, 'global')?.why ?? null, r.limit(c, t, lines[0], 2000e3, 'global')?.why ?? null);
    });
    expect(seen).toEqual([null, null, null, 'repeat', 'repeat', 'repeat', null]);
    expect(repeat.n).toBe(4);
    const local = await runInDurableObject(region(name), (r) => {
      const c = [...r.conns.values()].find((o) => o.account === a.c.id), t = r.talker(c, 0);
      return [0, 1, 2, 3, 4].map((i) => r.limit(c, t, 'same line again', i * 100e3, 'local')?.why ?? null);
    });
    expect(local).not.toContain('repeat');
  });

  it('shares the flood bucket between an account\'s tabs', async () => {
    const [a, b, name] = await room('old');
    const a2 = await player(name, 'Ann', a.c);
    await until(() => runInDurableObject(region(name), (r) => [...r.conns.values()].filter((o) => o.hello).length === 3));
    for (let i = 0; i < 10; i++) (i % 2 ? a2 : a).say('line ' + i);
    await sleep(300);
    expect(b.heard().length).toBe(CHAT.burst + 1);
  });
});

describe('VPN and datacenter sessions', () => {
  it('tags NordVPN, hosting and datacenter networks, not home ISPs or Cloudflare', () => {
    expect(isVpn({ cf: NORD })).toBe(true);
    expect(isVpn({ cf: { asn: 1, asOrganization: 'Some VPN Provider Ltd' } })).toBe(true);
    expect(isVpn({ cf: { asn: 14061, asOrganization: 'DIGITALOCEAN-ASN' } })).toBe(true);
    expect(isVpn({ cf: { asn: 6327, asOrganization: 'Shaw Communications Inc.' } })).toBe(false);
    expect(isVpn({ cf: { asn: 13335, asOrganization: 'Cloudflare, Inc.' } })).toBe(false);
    expect(isVpn({})).toBe(false);
  });

  it('keeps a VPN guest new for longer and tags its session', async () => {
    const before = Date.now();
    const a = await vpnAccount('Vee');
    expect(a.open).toBeGreaterThanOrEqual(before + CHAT_GUARD.vpn.ms);
    expect(await env.DB.prepare('SELECT vpn FROM sessions WHERE account_id = ? ORDER BY created_at DESC LIMIT 1').bind(a.id).first('vpn')).toBe(1);
    const home = client(ORIGIN);
    const id = (await home.call('POST', '/api/session')).data.account.id;
    expect(await env.DB.prepare('SELECT MAX(vpn) AS v FROM sessions WHERE account_id = ?').bind(id).first('v')).toBe(0);
  });

  it('lets a VPN guest message only friends and players who wrote first, even nearby and past the window, until signed in', async () => {
    const a = await vpnAccount('Vee', CHAT_GUARD.vpn.ms + 60e3), b = await account('Bo', 'old');
    const wa = await presenceAt(a, 50, 50), wb = await presenceAt(b, 55, 50);
    await sleep(100);
    let r = await a.call('POST', '/api/messages', { to: b.code, body: 'hey there' });
    expect([r.status, r.data.error]).toEqual([403, 'new_dm']);
    expect((await a.call('POST', '/api/messages', { to: b.code, body: 'see www.example.com' })).data.error).toBe('new_dm');
    expect((await dm(b, a, 'hello')).status).toBe(201);
    expect((await a.call('POST', '/api/messages', { to: b.code, body: 'see www.example.com' })).status).toBe(201);
    const c = await account('Cy', 'old');
    await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(a.id + '@test.ubc', a.id).run();
    expect((await a.call('POST', '/api/messages', { to: c.code, body: 'now signed in' })).status).toBe(201);
    wa.close(1000);
    wb.close(1000);
  });
});

describe('message limits', () => {
  it('lets a new player message only friends, players who wrote first and players nearby', async () => {
    const a = await account('Ann'), b = await account('Bo', 'old');
    let r = await dm(a, b, 'hi there');
    expect(r.status).toBe(403);
    expect(r.data.error).toBe('new_dm');
    expect((await dm(b, a, 'hello new person')).status).toBe(201);
    expect((await dm(a, b, 'hi there')).status).toBe(201);

    const c = await account('Cy', 'old');
    await a.call('POST', '/api/friends', { body: { action: 'add', code: c.code } });
    await c.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
    expect((await dm(a, c, 'hi friend')).status).toBe(201);

    const d = await account('Di', 'old');
    const wa = await presenceAt(a, 100, 100), wd = await presenceAt(d, 100 + RT.view * 2, 100);
    await sleep(100);
    expect((await dm(a, d, 'hi far away')).data.error).toBe('new_dm');
    wd.send(JSON.stringify(['p', 'world', 120, 100, 0]));
    expect(await until(async () => (await dm(a, d, 'hi nearby')).status === 201)).toBe(true);
    wa.close(1000);
    wd.close(1000);
  });

  it('keeps a new player\'s messages short and link-free; signing in lifts it', async () => {
    const a = await account('Ann'), b = await account('Bo', 'old');
    await dm(b, a, 'welcome');
    let r = await dm(a, b, 'y'.repeat(fresh.max + 1));
    expect([r.status, r.data.error]).toEqual([422, 'too_long']);
    r = await dm(a, b, 'see www.example.com');
    expect([r.status, r.data.error]).toEqual([422, 'no_links']);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE from_id = ?').bind(a.id).first('n')).toBe(0);
    const s = await account('Sig', 'signed'), t = await account('Tu', 'old');
    expect((await dm(s, t, 'see www.example.com ' + 'y'.repeat(fresh.max))).status).toBe(201);
  });

  it('refuses the same message sent over and over, from anyone', async () => {
    const a = await account('Ann', 'old');
    const to = [await account('B1', 'old'), await account('B2', 'old'), await account('B3', 'old')];
    const spam = 'Check out my shop at the Nest';
    expect((await dm(a, to[0], spam)).status).toBe(201);
    expect((await dm(a, to[1], spam.toUpperCase())).status).toBe(201);
    const r = await dm(a, to[2], spam);
    expect([r.status, r.data.error]).toEqual([429, 'duplicate']);
    for (const b of to) expect((await dm(a, b, 'hi')).status).toBe(201);
    expect((await dm(a, to[0], 'hi')).status).toBe(201);
  });
});
