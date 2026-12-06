import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, BAN, regionName } from '../../src/net/protocol.js';
import { BAN_LINES } from '../../src/net/banlines.js';
import { banAccount, muteAccount, liftMute, retryKicks } from '../bans.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
let ips = 0;

async function account(name, ip = 'fd00::ba:' + (++ips).toString(16), cf = undefined) {
  const c = client(ORIGIN);
  c.ip = ip;
  c.device = 'dev-' + crypto.randomUUID();
  const raw = c.call;
  c.call = (method, path, o = {}) => raw(method, path, { cf, ...o, headers: { 'CF-Connecting-IP': ip, 'X-Device': c.device, ...o.headers } });
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

const socket = (c, room) => worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);

async function player(room, name) {
  const c = await account(name);
  const ws = (await socket(c, room)).webSocket;
  const p = { ws, c, text: [], closed: null };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  ws.addEventListener('close', (e) => { p.closed = e.code; });
  await until(() => p.text.find((m) => m[0] === 'w'));
  const pres = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).webSocket;
  pres.accept();
  p.pres = pres;
  p.ptext = [];
  p.tid = p.text.find((m) => m[0] === 'w')[1];
  pres.addEventListener('message', (e) => p.ptext.push(JSON.parse(e.data)));
  pres.addEventListener('close', (e) => { p.presClosed = e.code; });
  pres.send(JSON.stringify(['p', room, 0, 0, 0]));
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  p.feed = () => p.text.filter((m) => m[1]?.[1] === 'feed').flatMap((m) => m[1][2]);
  return p;
}

const admin = (method, path, body) => client(ORIGIN).call(method, '/api/admin/' + path, { body, headers: ADMIN });

describe('bans', () => {
  it('needs the admin key', async () => {
    expect((await client(ORIGIN).call('GET', '/api/admin/bans')).status).toBe(404);
    expect((await client(ORIGIN).call('GET', '/api/admin/bans', { headers: { Authorization: 'Bearer wrong-key-wrong-key-00' } })).status).toBe(404);
    expect((await admin('GET', 'bans')).status).toBe(200);
  });

  it('refuses a banned account everywhere, and an unban restores it', async () => {
    const bad = await account('Troll'), friend = await account('Pal');
    await env.DB.prepare("INSERT INTO posters (id, account_id, tx, tz, x, y, z, nx, ny, nz, created_at, expires_at) VALUES ('pb1', ?, 0, 0, 0, 0, 0, 1, 0, 0, ?, ?)").bind(bad.id, Date.now(), Date.now() + 86400000).run();
    const r = await admin('POST', 'bans', { action: 'ban', code: bad.code, ms: 3 * 86400000, reason: 'Slurs in chat' });
    expect(r.status).toBe(201);
    expect(r.data.ban).toMatchObject({ code: bad.code, name: 'Troll', reason: 'Slurs in chat', announced: true });

    const s = await bad.call('POST', '/api/session');
    expect(s.status).toBe(403);
    expect(s.data).toMatchObject({ error: 'banned', ban: { reason: 'Slurs in chat' } });
    expect(s.data.ban.until).toBeGreaterThan(Date.now());
    expect(s.setCookie).toBeNull();
    for (const [m, path, body] of [['PUT', '/api/save', { version: 0, data: {} }], ['POST', '/api/messages', { to: friend.code, body: 'hi' }], ['POST', '/api/transfers', { to: friend.code, c: 100 }],
      ['POST', '/api/posters', {}], ['POST', '/api/econ', { acts: [] }], ['PUT', '/api/profile', { name: 'Fresh' }], ['POST', '/api/report', { code: friend.code }]]) {
      expect((await bad.call(m, path, { body })).status, path).toBe(403);
    }
    expect((await socket(bad, 'world')).status).toBe(403);
    expect((await env.DB.prepare('SELECT status FROM posters WHERE id = ?').bind('pb1').first()).status).toBe('banned');
    expect((await friend.call('POST', '/api/session')).status).toBe(200);

    const listed = (await admin('GET', 'bans')).data.bans.find((b) => b.code === bad.code);
    expect(listed).toMatchObject({ active: true, reason: 'Slurs in chat' });
    expect((await admin('GET', 'players?q=' + bad.code)).data.players[0]).toMatchObject({ code: bad.code, banned: true });

    expect((await admin('POST', 'bans', { action: 'unban', code: bad.code })).data.lifted).toBe(true);
    expect((await bad.call('POST', '/api/session')).status).toBe(200);
    expect((await socket(bad, 'world')).status).toBe(101);
    expect((await env.DB.prepare('SELECT status FROM posters WHERE id = ?').bind('pb1').first()).status).toBe('live');
  });

  it('refuses a new guest from a banned IP hash, and only from it', async () => {
    const bad = await account('Evader');
    await banAccount(env, bad.id, { reason: 'x', quiet: true });
    const again = client(ORIGIN);
    const r = await again.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': bad.ip } });
    expect(r.status).toBe(403);
    expect(r.data.ban.until).toBeNull();
    expect((await client(ORIGIN).call('POST', '/api/session')).status).toBe(201);
    const row = await env.DB.prepare('SELECT ip_hash, session_hash FROM bans WHERE account_id = ?').bind(bad.id).first();
    expect(row.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ip_hash).not.toContain(bad.ip);
    expect(row.session_hash).toBeTruthy();
    await env.DB.prepare('UPDATE bans SET issued_at = ? WHERE account_id = ?').bind(Date.now() - (BAN.ipDays + 1) * 86400000, bad.id).run();
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': bad.ip } })).status).toBe(201);
  });

  it('takes the IP hash from the banned player\'s next session call when the ban had none', async () => {
    const bad = await account('Old');
    await env.DB.prepare('UPDATE sessions SET ip_hash = NULL WHERE account_id = ?').bind(bad.id).run();
    await banAccount(env, bad.id, { quiet: true });
    expect((await env.DB.prepare('SELECT ip_hash FROM bans WHERE account_id = ?').bind(bad.id).first()).ip_hash).toBeNull();
    expect((await bad.call('POST', '/api/session')).status).toBe(403);
    expect((await env.DB.prepare('SELECT ip_hash FROM bans WHERE account_id = ?').bind(bad.id).first()).ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': bad.ip } })).status).toBe(403);
  });

  it('lets a timed ban run out', async () => {
    const bad = await account('Brief');
    const ban = await banAccount(env, bad.id, { ms: 60000, quiet: true });
    expect((await bad.call('POST', '/api/session')).status).toBe(403);
    await env.DB.prepare('UPDATE bans SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, ban.id).run();
    expect((await bad.call('POST', '/api/session')).status).toBe(200);
  });

  it('kicks the live sockets and tells every room with a system line, never the reason', async () => {
    const room = 'bans-live';
    const bad = await player(room, 'Griefer'), other = await player(room, 'Watcher');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    const elsewhere = await player('bans-other', 'Far');
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (o) => o.accts.get(bad.c.id)?.room === room && o.accts.get(elsewhere.c.id)?.room === 'bans-other'));
    await admin('POST', 'bans', { action: 'ban', code: bad.c.code, reason: 'secret reason' });
    await until(() => bad.closed === BAN.kick && bad.presClosed === BAN.kick);
    const line = await until(() => other.feed().find((f) => f.k === 'ban'));
    expect(line.name).toBe('Griefer');
    expect(BAN_LINES[line.n]).toContain('{name}');
    expect(JSON.stringify(other.text)).not.toContain('secret reason');
    await until(() => elsewhere.feed().find((f) => f.k === 'ban'));
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].length === 1));
    expect((await socket(bad.c, room)).status).toBe(403);
  });

  it('stays quiet with quiet', async () => {
    const room = 'bans-quiet';
    const bad = await player(room, 'Hush'), other = await player(room, 'Ear');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (o) => o.accts.get(bad.c.id)?.room === room));
    await admin('POST', 'bans', { action: 'ban', code: bad.c.code, quiet: true });
    await until(() => bad.closed === BAN.kick);
    await new Promise((r) => setTimeout(r, 100));
    expect(other.feed().find((f) => f.k === 'ban')).toBeUndefined();
  });

  it('mutes room chat and DMs live and on reconnect, tells only the muted player, and lifts', async () => {
    const room = 'mutes-live';
    const loud = await player(room, 'Loud'), ear = await player(room, 'Ear2');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (o) => o.accts.get(loud.c.id)?.room === room));
    const said = () => ear.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
    const r = await admin('POST', 'bans', { action: 'mute', code: loud.c.code, ms: 3600000, reason: 'spam' });
    expect(r.status).toBe(201);
    expect(r.data.mute.id).toBeGreaterThan(0);
    loud.ws.send(JSON.stringify([0, ['e', 'chat', 'still here']]));
    const told = await until(() => loud.text.find((m) => m[1]?.[1] === 'muted'));
    expect(told[1][2]).toBeGreaterThan(Date.now());
    expect(said()).not.toContain('still here');
    expect(ear.text.some((m) => m[1]?.[1] === 'muted')).toBe(false);
    expect((await loud.c.call('POST', '/api/messages', { body: { to: ear.c.code, body: 'hi' } })).status).toBe(403);
    expect((await loud.c.call('POST', '/api/session')).status).toBe(200);
    expect((await socket(loud.c, room)).status).toBe(101);
    const row = await env.DB.prepare("SELECT kind, actor FROM bans WHERE id = ?").bind(r.data.mute.id).first();
    expect(row).toEqual({ kind: 'mute', actor: 'key' });

    expect((await admin('POST', 'bans', { action: 'unmute', code: loud.c.code })).data.lifted).toBe(true);
    loud.ws.send(JSON.stringify([0, ['e', 'chat', 'back again']]));
    await until(() => said().includes('back again'));
  });

  it('gives a muted account a muted flag on its next socket, and lifts from server code', async () => {
    const room = 'mutes-later';
    const c = await account('Later');
    const m = await muteAccount(env, c.id, { ms: 3600000, actor: 'auto' });
    expect(m).toMatchObject({ code: c.code, reason: '' });
    const ws = (await socket(c, room)).webSocket;
    ws.accept();
    const text = [];
    ws.addEventListener('message', (e) => text.push(JSON.parse(e.data)));
    await until(() => text.find((x) => x[0] === 'w'));
    ws.send(JSON.stringify([0, ['h', 'id-later', 'Later', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.hello)));
    ws.send(JSON.stringify([0, ['e', 'chat', 'hello']]));
    await until(() => text.find((x) => x[1]?.[1] === 'muted'));
    const watcher = await player(room, 'Seen');
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (o) => o.accts.get(watcher.c.id)?.room === room));
    expect(await liftMute(env, c.id)).toBe(true);
    expect(await runInDurableObject(region(room), (r) => [...r.conns.values()].find((o) => o.account === c.id).mute)).toBe(0);
  });

  it('blocks a muted player\'s voice: proximity signals both ways, the party call and friend calls, and hangs up the other side', async () => {
    const room = 'mute-voice';
    const loud = await player(room, 'Mic'), ear = await player(room, 'Ear3');
    const send = (p, to, msg) => p.ws.send(JSON.stringify([to, msg]));
    const voice = (p, from) => p.text.filter((m) => m[0] === from && m[1]?.[0] === 'v').map((m) => m[1][1]);
    const ends = () => ear.ptext.filter((m) => m[0] === 'c' && m[1] === loud.c.code && m[2].t === 'end' && m[2].id === '*');
    const seated = () => runInDurableObject(region(room), (r) => !!r.parties.of.get(loud.c.id)?.call.has(loud.c.id));
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    send(loud, ear.tid, ['v', { d: 'offer' }]);
    await until(() => voice(ear, loud.tid).length === 1);
    send(loud, 0, ['e', 'party', ['invite', ear.c.code]]);
    await until(() => ear.text.find((m) => m[1]?.[1] === 'party' && m[1][2]?.t === 'invite'));
    send(ear, 0, ['e', 'party', ['yes', loud.c.code]]);
    await until(() => runInDurableObject(region(room), (r) => r.parties.of.get(loud.c.id)?.members.length === 2));
    send(loud, 0, ['e', 'party', ['call', 1]]);
    await until(seated);
    await loud.c.call('POST', '/api/friends', { body: { action: 'add', code: ear.c.code } });
    await ear.c.call('POST', '/api/friends', { body: { action: 'accept', code: loud.c.code } });
    await until(() => ear.ptext.find((m) => m[0] === 'r'));
    loud.pres.send(JSON.stringify(['c', ear.c.code, { t: 'ring', id: 'r1' }]));
    await until(() => ear.ptext.find((m) => m[0] === 'c' && m[2].t === 'ring' && m[2].id === 'r1'));

    expect((await admin('POST', 'bans', { action: 'mute', code: loud.c.code, ms: 3600000 })).status).toBe(201);
    await until(() => voice(ear, loud.tid).some((v) => v.x === 1));
    await until(() => ends().length === 1);
    expect(await seated()).toBe(false);

    send(loud, ear.tid, ['v', { d: 'again' }]);
    send(ear, loud.tid, ['v', { d: 'back' }]);
    send(loud, 0, ['e', 'party', ['call', 1]]);
    await until(() => loud.text.find((m) => m[1]?.[1] === 'party' && m[1][2]?.why === 'muted'));
    loud.pres.send(JSON.stringify(['c', ear.c.code, { t: 'ring', id: 'r2' }]));
    loud.pres.send(JSON.stringify(['p', room, 7, 7, 0]));
    send(loud, 0, ['e', 'emote', 'wave']);
    send(ear, 0, ['e', 'emote', 'wave']);
    await until(() => ear.text.find((m) => m[0] === loud.tid && m[1]?.[1] === 'emote'));
    await until(() => loud.text.find((m) => m[0] === ear.tid && m[1]?.[1] === 'emote'));
    await until(() => ear.ptext.find((m) => m[0] === 'f' && m[1].some((e) => e[0] === loud.c.code && e[2] === 7)));
    expect(voice(ear, loud.tid)).toEqual([{ d: 'offer' }, { x: 1 }]);
    expect(voice(loud, ear.tid)).toEqual([]);
    expect(ear.ptext.some((m) => m[0] === 'c' && m[2].id === 'r2')).toBe(false);
    expect(await seated()).toBe(false);

    await liftMute(env, loud.c.id);
    send(loud, ear.tid, ['v', { d: 'later' }]);
    await until(() => voice(ear, loud.tid).some((v) => v.d === 'later'));
  });

  it('times out: kicks now, refuses the account, its device and new guests from its IP, then lets them all back', async () => {
    const room = 'timeouts';
    const bad = await player(room, 'Brat'), roomie = await account('Roomie', bad.c.ip);
    expect((await admin('POST', 'bans', { action: 'timeout', code: bad.c.code })).status).toBe(400);
    const r = await admin('POST', 'bans', { action: 'timeout', code: bad.c.code, ms: 3600000, reason: 'cool off' });
    expect(r.status).toBe(201);
    expect(r.data.ban).toMatchObject({ announced: false, reason: 'cool off' });
    expect(r.data.ban.until).toBeGreaterThan(Date.now());
    await until(() => bad.closed === BAN.kick);
    const row = await env.DB.prepare('SELECT device, ip_hash, expires_at FROM bans WHERE id = ?').bind(r.data.ban.id).first();
    expect(row.device).toBe(bad.c.device);
    expect(row.ip_hash).toMatch(/^[0-9a-f]{64}$/);

    const s = await bad.c.call('POST', '/api/session');
    expect(s.status).toBe(403);
    expect(s.data.ban).toEqual({ until: row.expires_at, reason: 'cool off' });
    const alt = client(ORIGIN);
    expect((await alt.call('POST', '/api/session', { headers: { 'X-Device': bad.c.device } })).status).toBe(403);
    expect((await alt.call('POST', '/api/session', { headers: { Cookie: 'ubcsim_device=' + bad.c.device } })).status).toBe(403);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': bad.c.ip } })).status).toBe(403);
    expect((await roomie.call('POST', '/api/session')).status).toBe(200);

    await env.DB.prepare('UPDATE bans SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, r.data.ban.id).run();
    expect((await bad.c.call('POST', '/api/session')).status).toBe(200);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'X-Device': bad.c.device } })).status).toBe(201);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': bad.c.ip } })).status).toBe(201);
  });

  it('hands every browser a device id, kept from its cookie or its X-Device copy', async () => {
    const c = client(ORIGIN);
    const r = await c.call('POST', '/api/session');
    expect(r.data.device).toMatch(/^[\w-]{16,64}$/);
    expect(r.setCookie).toContain('ubcsim_device=' + r.data.device);
    expect((await c.call('POST', '/api/session', { headers: { 'X-Device': r.data.device } })).data.device).toBe(r.data.device);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'X-Device': 'short' } })).data.device).not.toBe('short');
  });

  it('never IP-blocks UBC\'s network or a mobile carrier, but still locks the account and device', async () => {
    const ubc = await account('Campus', 'fd00::ubc:1', { asn: 393249 });
    const ban = await banAccount(env, ubc.id, { quiet: true });
    const row = await env.DB.prepare('SELECT ip_hash, device FROM bans WHERE id = ?').bind(ban.id).first();
    expect(row).toEqual({ ip_hash: null, device: ubc.device });
    expect((await ubc.call('POST', '/api/session')).status).toBe(403);
    expect((await env.DB.prepare('SELECT ip_hash FROM bans WHERE id = ?').bind(ban.id).first()).ip_hash).toBeNull();
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': ubc.ip }, cf: { asn: 393249 } })).status).toBe(201);
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'X-Device': ubc.device }, cf: { asn: 393249 } })).status).toBe(403);

    const phone = await account('Phone', 'fd00::bell:1', { asn: 36522 });
    await banAccount(env, phone.id, { ms: 3600000, quiet: true });
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': phone.ip }, cf: { asn: 36522 } })).status).toBe(201);

    const home = await account('Home', 'fd00::shaw:1', { asn: 6327 });
    await banAccount(env, home.id, { quiet: true });
    expect((await client(ORIGIN).call('POST', '/api/session', { headers: { 'CF-Connecting-IP': home.ip }, cf: { asn: 6327 } })).status).toBe(403);
  });

  it('re-runs a kick for a banned account and refuses it for others', async () => {
    const c = await account('Kicky');
    expect((await admin('POST', 'bans', { action: 'kick', code: c.code })).status).toBe(409);
    const b = await banAccount(env, c.id, { quiet: true, actor: 'auto' });
    expect(b.kicked).toBe(true);
    expect(b.id).toBeGreaterThan(0);
    expect((await admin('POST', 'bans', { action: 'kick', code: c.code, quiet: true })).data.kicked).toBe(true);
  });

  it('lets an admin session use every admin route, records it as the actor, and refuses other sessions', async () => {
    const boss = await account('Boss'), plain = await account('Plain'), target = await account('Target');
    await env.DB.prepare("UPDATE accounts SET role = 'admin' WHERE id = ?").bind(boss.id).run();
    const routes = [['GET', '/api/admin/bans'], ['POST', '/api/admin/bans', { action: 'mute', code: target.code, ms: 60000 }], ['GET', '/api/admin/players?q=Tar'], ['GET', '/api/admin/reports'], ['GET', '/api/admin/posters'], ['GET', '/api/admin/perf']];
    for (const [m, path, body] of routes) {
      expect((await plain.call(m, path, { body })).status, path).toBe(403);
      expect((await client(ORIGIN).call(m, path, { body })).status, path).toBe(404);
      expect((await boss.call(m, path, { body })).status, path).toBeLessThan(300);
    }
    const row = await env.DB.prepare("SELECT actor FROM bans WHERE account_id = ? AND kind = 'mute'").bind(target.id).first();
    expect(row.actor).toBe(boss.id);
    expect((await boss.call('POST', '/api/admin/bans', { body: { action: 'ban', code: boss.code } })).status).toBe(400);
    const s = await plain.call('POST', '/api/session');
    expect(s.data.staff).toContain(boss.code);
    expect(s.data.account.role).toBeUndefined();
    expect((await boss.call('POST', '/api/session')).data.account.role).toBe('admin');
    await env.DB.prepare('UPDATE accounts SET role = NULL WHERE id = ?').bind(boss.id).run();
  });

  it('retries a kick that did not land from the cron, with its announcement, then clears it', async () => {
    const room = 'bans-retry';
    const bad = await player(room, 'Late'), other = await player(room, 'Ear3');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (o) => o.accts.get(bad.c.id)?.room === room));
    const { meta } = await env.DB.prepare("INSERT INTO bans (account_id, kind, reason, issued_at, kick) VALUES (?, 'ban', '', ?, ?)").bind(bad.c.id, Date.now(), JSON.stringify({ name: 'Late', n: 2 })).run();
    expect(await retryKicks(env)).toBeGreaterThanOrEqual(1);
    await until(() => bad.closed === BAN.kick);
    expect((await until(() => other.feed().find((f) => f.k === 'ban'))).n).toBe(2);
    expect((await env.DB.prepare('SELECT kick FROM bans WHERE id = ?').bind(meta.last_row_id).first()).kick).toBeNull();
    await env.DB.prepare('UPDATE bans SET kick = ?, issued_at = ? WHERE id = ?').bind('{}', Date.now() - BAN.kickRetryMs - 1, meta.last_row_id).run();
    expect(await retryKicks(env)).toBe(0);
  });

  it('lists chat reports with their lines', async () => {
    const a = await account('Reporter'), b = await account('Rude');
    await a.call('POST', '/api/report', { body: { code: b.code, reason: 'harassment', note: 'keeps following me', lines: ['you are bad'] } });
    const rep = (await admin('GET', 'reports')).data.reports.find((r) => r.about.code === b.code);
    expect(rep).toMatchObject({ by: { code: a.code, name: 'Reporter' }, about: { name: 'Rude' }, reason: 'harassment', note: 'keeps following me', lines: ['you are bad'] });
    expect((await admin('GET', 'players?q=Rud')).data.players.some((p) => p.code === b.code && p.reports === 1)).toBe(true);
  });
});
