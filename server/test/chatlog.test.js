import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { muteAccount } from '../bans.js';
import { pruneChatLog, ChatLog } from '../chatlog.js';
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
async function player(room, name, x = 0, z = 0) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await established(id);
  await c.call('PUT', '/api/profile', { body: { name } });
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), env)).webSocket;
  const p = { c, id, code, name, text: [], pres: [] };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  pws.addEventListener('message', (e) => p.pres.push(JSON.parse(e.data)));
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.say = (text, scope) => ws.send(JSON.stringify([0, scope ? ['e', 'chat', text, scope] : ['e', 'chat', text]]));
  p.party = (op, ...args) => ws.send(JSON.stringify([0, ['e', 'party', [op, ...args]]]));
  p.local = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
  p.partyLines = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'say').map((m) => m[1][2].text);
  p.global = () => p.pres.filter((m) => m[0] === 'g').map((m) => m[2]);
  p.partyState = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'state').at(-1)?.[1][2];
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null]]));
  pws.send(JSON.stringify(['p', room, x, z, 0]));
  await until(() => p.partyState());
  return p;
}

async function join(lead, other) {
  lead.party('invite', other.code);
  await until(() => other.text.some((m) => m[1]?.[2]?.t === 'invite'));
  other.party('yes', lead.code);
  await until(() => other.partyState()?.id);
  return other.partyState().id;
}

describe('chat log', () => {
  it('logs room lines with their verdict, keeps the original of a replaced line and drops for a mute or a flood', async () => {
    const room = 'log-room';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 5, 0);
    a.say('hello there');
    a.say('what the fuck');
    a.say("you're so ugly");
    await until(() => b.local().length === 3);
    const shown = b.local()[2];
    expect(SILLY.has(shown)).toBe(true);
    for (let i = 0; i < CHAT.burst + 2; i++) a.say('spam ' + i);
    await sleep(150);
    await flush(room);
    const rows = await until(async () => ((await logOf(a)).length >= 5 ? logOf(a) : null));
    expect(rows.slice(0, 3)).toEqual([
      { room, name: 'Ann', text: 'hello there', sent: null, verdict: 'ok' },
      { room, name: 'Ann', text: 'what the fuck', sent: null, verdict: 'masked' },
      { room, name: 'Ann', text: "you're so ugly", sent: shown, verdict: 'replaced:harass' },
    ]);
    expect(rows.some((r) => r.verdict === 'dropped:flood' && r.text.startsWith('spam'))).toBe(true);

    await muteAccount(env, b.id, { ms: 3600000, reason: 'test' });
    await runInDurableObject(region(room), (r) => { for (const o of r.conns.values()) if (o.account === b.id) o.mute = Date.now() + 3600000; });
    b.say('n1gg3r');
    await until(() => b.text.find((m) => m[1]?.[1] === 'muted'));
    await flush(room);
    expect(await logOf(b)).toEqual([{ room, name: 'Bo', text: 'n1gg3r', sent: null, verdict: 'dropped:muted' }]);
  });

  it('logs a slur line under replaced:slur with what went out instead', async () => {
    const room = 'log-slur';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 5, 0);
    a.say('you f4ggot');
    await until(() => b.local().length === 1);
    await flush(room);
    expect(await logOf(a)).toEqual([{ room, name: 'Ann', text: 'you f4ggot', sent: b.local()[0], verdict: 'replaced:slur' }]);
  });

  it('logs Global lines as global and party lines as party:<id>, from both party paths', async () => {
    const room = 'log-scopes';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 500, 0);
    const id = await join(a, b);
    a.say('hi everyone', 'global');
    await until(() => b.global().includes('hi everyone'));
    a.say('party via chat', 'party');
    a.party('say', 'party via op');
    await until(() => b.partyLines().length === 2);
    await sleep(50);
    await flush(room);
    const rows = await logOf(a);
    expect(rows.map((r) => [r.room, r.text, r.verdict])).toEqual(expect.arrayContaining([
      ['global', 'hi everyone', 'ok'], ['party:' + id, 'party via chat', 'ok'], ['party:' + id, 'party via op', 'ok'],
    ]));
  });

  it('keeps chat going when a D1 write fails', async () => {
    const room = 'log-fail';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 5, 0);
    await runInDurableObject(region(room), (r) => {
      r.chatLog.env = { DB: { prepare: () => { throw new Error('d1 down'); }, batch: () => Promise.reject(new Error('d1 down')) } };
    });
    a.say('still here');
    a.say('and here', 'global');
    await until(() => b.local().includes('still here') && b.global().includes('and here'));
    await expect(flush(room)).resolves.toBeUndefined();
    a.say('after the failure');
    await until(() => b.local().includes('after the failure'));
    expect(await logOf(a)).toEqual([]);

    const log = new ChatLog({ DB: { batch: () => Promise.reject(new Error('d1 down')), prepare: () => ({ bind: () => ({}) }) } }, null);
    log.add({ account: 'x', name: 'X' }, 'world', 'hi', 'ok');
    await expect(log.flush()).resolves.toBeUndefined();
  });

  it('attaches the reported player\'s server lines to a report instead of the client\'s', async () => {
    const room = 'log-report';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 5, 0);
    b.say('first');
    b.say('you are so ugly');
    b.say('elsewhere', 'global');
    await until(() => a.local().length === 2 && a.global().includes('elsewhere'));
    const shown = a.local()[1];
    await sleep(50);
    const r = await a.c.call('POST', '/api/report', { body: { code: b.code, reason: 'harassment', lines: ['made up'] } });
    expect(r.status).toBe(201);
    const row = await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(a.id).first();
    const d = JSON.parse(row.detail);
    expect(d.lines).toEqual(['first', shown, 'elsewhere']);
    expect(d.log.map((l) => [l.room, l.text, l.sent ?? null, l.verdict])).toEqual([
      [room, 'first', null, 'ok'], [room, 'you are so ugly', shown, 'replaced:harass'], ['global', 'elsewhere', null, 'ok'],
    ]);
    const admin = { Authorization: 'Bearer ' + env.ADMIN_KEY };
    const listed = (await client(ORIGIN).call('GET', '/api/admin/reports', { headers: admin })).data.reports.find((x) => x.about.code === b.code);
    expect(listed.log[1]).toMatchObject({ text: 'you are so ugly', sent: shown, verdict: 'replaced:harass' });
    const queued = (await client(ORIGIN).call('GET', '/api/admin/queue', { headers: admin })).data.players.find((p) => p.code === b.code);
    expect(queued.log.map((l) => l.text)).toEqual(['first', 'you are so ugly', 'elsewhere']);
  });

  it('deletes rows older than CHATLOG.days in the cron', async () => {
    const now = Date.now();
    const put = (at, text) => env.DB.prepare("INSERT INTO chat_log (at, room, account_id, name, text, verdict) VALUES (?, 'world', 'prune-acct', 'P', ?, 'ok')").bind(at, text).run();
    await put(now - CHATLOG.days * DAY - 1000, 'old');
    await put(now - CHATLOG.days * DAY + 60e3, 'recent');
    await pruneChatLog(env, now);
    const { results } = await env.DB.prepare("SELECT text FROM chat_log WHERE account_id = 'prune-acct'").all();
    expect(results.map((r) => r.text)).toEqual(['recent']);
  });

  it('shows a player\'s lines to staff only', async () => {
    const room = 'log-staff';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo', 5, 0);
    a.say('you are so ugly');
    await until(() => b.local().length === 1);
    await flush(room);
    const path = '/api/admin/chat?code=' + a.code + '&hours=2';
    expect((await client(ORIGIN).call('GET', path)).status).toBe(404);
    expect((await b.c.call('GET', path)).status).toBe(403);
    await env.DB.prepare("UPDATE accounts SET role = 'helper' WHERE id = ?").bind(b.id).run();
    const r = await b.c.call('GET', path);
    expect(r.status).toBe(200);
    expect(r.data.hours).toBe(2);
    expect(r.data.lines).toEqual([{ at: expect.any(Number), room, name: 'Ann', text: 'you are so ugly', sent: b.local()[0], verdict: 'replaced:harass' }]);
    const key = await client(ORIGIN).call('GET', '/api/admin/chat?id=' + a.id, { headers: { Authorization: 'Bearer ' + env.ADMIN_KEY } });
    expect([key.status, key.data.lines.length, key.data.hours]).toEqual([200, 1, CHATLOG.hours]);
    expect((await b.c.call('GET', '/api/admin/chat?code=ZZZZZZZ')).status).toBe(404);
  });
});
