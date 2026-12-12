import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../index.js';
import { client, established, logLine } from './helpers.js';
import { HOOKS, KINDS, hookFor, postDiscord } from '../discord.js';
import { ChatMirror, mirrorText, mirrorWho } from '../chatmirror.js';
import { CHATMIRROR, ALERTS } from '../modconfig.js';
import { CHAT_KINDS } from '../linestyle.js';
import { logAnomaly } from '../save.js';
import { printAlert, printQueueAlert } from '../alerts.js';
import { SESSION_COOKIE, RT, PRESENCE, CHAT, regionName } from '../../src/net/protocol.js';
import { sillyLines } from '../../src/net/silly.js';

const ORIGIN = 'https://ubcsim.test';
const URLS = { old: 'https://discord.test/api/webhooks/1/old', automations: 'https://discord.test/api/webhooks/2/auto', feedback: 'https://discord.test/api/webhooks/3/feedback', kudos: 'https://discord.test/api/webhooks/4/kudos', logs: 'https://discord.test/api/webhooks/5/logs', chat: 'https://discord.test/api/webhooks/6/chat', players: 'https://discord.test/api/webhooks/7/players', ops: 'https://discord.test/api/webhooks/8/ops', events: 'https://discord.test/api/webhooks/9/events' };
const ALL = { DISCORD_WEBHOOK_URL: URLS.old, AUTOMATIONS_WEBHOOK_URL: URLS.automations, FEEDBACK_WEBHOOK_URL: URLS.feedback, KUDOS_WEBHOOK_URL: URLS.kudos, LOGS_WEBHOOK_URL: URLS.logs, CHAT_WEBHOOK_URL: URLS.chat, PLAYER_MESSAGES_WEBHOOK_URL: URLS.players, OPS_WEBHOOK_URL: URLS.ops, EVENTS_WEBHOOK_URL: URLS.events };
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const H = 3600e3;
const NAMES = Object.fromEntries(Object.entries(URLS).map(([k, v]) => [v, k]));
/** A mirror message as the lines it shows: its content lines, then its embeds' text. */
const shown = (body) => [...(body.content ? body.content.split('\n') : []), ...(body.embeds || []).map((e) => e.description)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await sleep(10);
  }
};

/** Fakes fetch for the webhook URLs: records { to, body } and answers with respond(to, n). */
const hooked = (respond = () => new Response(null, { status: 204 })) => {
  const sent = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const to = NAMES[String(url)];
    if (!to) return real(url, init);
    sent.push({ to, body: JSON.parse(init.body) });
    return respond(to, sent.length);
  });
  sent.of = (to) => sent.filter((s) => s.to === to).map((s) => s.body);
  return sent;
};
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

afterEach(() => vi.restoreAllMocks());

async function account(name, role = null, overrides = ALL) {
  const c = client(ORIGIN, overrides);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, c.id).run();
  expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

describe('webhook routing', () => {
  it('sends each kind to its channel secret', () => {
    const want = { digest: 'automations', newsletter: 'automations', event: 'events', sky: 'events', frenzy: 'events', weather: 'events', summary: 'automations', feedback: 'feedback', kudos: 'kudos', mod: 'logs', report: 'logs', automod: 'logs', admin: 'logs', market: 'logs', ops: 'ops', chat: 'chat', chatplayer: 'players' };
    expect(KINDS).toEqual(want);
    for (const [kind, channel] of Object.entries(want)) expect(hookFor(ALL, kind)).toBe(URLS[channel]);
    expect(Object.values(HOOKS).sort()).toEqual(['AUTOMATIONS_WEBHOOK_URL', 'CHAT_WEBHOOK_URL', 'EVENTS_WEBHOOK_URL', 'FEEDBACK_WEBHOOK_URL', 'KUDOS_WEBHOOK_URL', 'LOGS_WEBHOOK_URL', 'OPS_WEBHOOK_URL', 'PLAYER_MESSAGES_WEBHOOK_URL']);
    expect(hookFor(ALL, 'nope')).toBe('');
  });

  it('falls back to DISCORD_WEBHOOK_URL when a channel secret is unset, and the chat mirror never does', () => {
    const only = { DISCORD_WEBHOOK_URL: URLS.old };
    for (const kind of ['digest', 'feedback', 'kudos', 'mod', 'report', 'automod', 'admin', 'ops']) expect(hookFor(only, kind)).toBe(URLS.old);
    for (const kind of ['event', 'sky', 'frenzy', 'weather']) expect(hookFor(only, kind)).toBe('');
    for (const kind of ['event', 'sky', 'frenzy', 'weather']) expect(hookFor({ ...ALL, EVENTS_WEBHOOK_URL: '' }, kind)).toBe('');
    expect(hookFor({ ...ALL, OPS_WEBHOOK_URL: '' }, 'ops')).toBe(URLS.logs);
    expect(hookFor(only, 'chat')).toBe('');
    expect(hookFor({ ...ALL, CHAT_WEBHOOK_URL: '' }, 'chat')).toBe('');
    expect(hookFor({ ...ALL, CHAT_WEBHOOK_URL: '', PLAYER_MESSAGES_WEBHOOK_URL: '' }, 'chat')).toBe('');
    expect(hookFor(only, 'chatplayer')).toBe('');
    expect(hookFor({ ...ALL, CHAT_WEBHOOK_URL: '', PLAYER_MESSAGES_WEBHOOK_URL: '' }, 'chatplayer')).toBe('');
    expect(hookFor({ ...ALL, PLAYER_MESSAGES_WEBHOOK_URL: '' }, 'chatplayer')).toBe(URLS.chat);
    expect(hookFor({ ...ALL, PLAYER_MESSAGES_WEBHOOK_URL: 'not a url' }, 'chatplayer')).toBe(URLS.chat);
    expect(hookFor({ ...ALL, CHAT_WEBHOOK_URL: '' }, 'chatplayer')).toBe(URLS.players);
    expect(hookFor({ DISCORD_WEBHOOK_URL: URLS.old, FEEDBACK_WEBHOOK_URL: URLS.feedback }, 'kudos')).toBe(URLS.feedback);
    expect(hookFor({ DISCORD_WEBHOOK_URL: URLS.old, FEEDBACK_WEBHOOK_URL: URLS.feedback }, 'digest')).toBe(URLS.old);
    expect(hookFor({ FEEDBACK_WEBHOOK_URL: URLS.feedback }, 'digest')).toBe(URLS.feedback);
    expect(hookFor({ FEEDBACK_WEBHOOK_URL: URLS.feedback }, 'mod')).toBe('');
    expect(hookFor({ LOGS_WEBHOOK_URL: 'not a url', DISCORD_WEBHOOK_URL: URLS.old }, 'mod')).toBe(URLS.old);
    expect(hookFor({}, 'feedback')).toBe('');
  });

  it('forces allowed_mentions to parse nothing and never throws or logs the URL', async () => {
    const sent = hooked();
    expect(await postDiscord(ALL, 'mod', { content: '@everyone', allowed_mentions: { parse: ['everyone'] } })).toEqual({ ok: true, status: 204, retryAfter: 0 });
    expect([...sent]).toEqual([{ to: 'logs', body: { content: '@everyone', allowed_mentions: { parse: [] } } }]);
    expect(await postDiscord({}, 'mod', { content: 'x' })).toEqual({ ok: false, status: 0, retryAfter: 0 });
    vi.restoreAllMocks();
    const errors = quiet();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('connect failed ' + URLS.logs));
    expect(await postDiscord(ALL, 'mod', { content: 'x' })).toEqual({ ok: false, status: 0, retryAfter: 0 });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ retry_after: 2.5 }), { status: 429 }));
    expect(await postDiscord(ALL, 'chat', { content: 'x' })).toEqual({ ok: false, status: 429, retryAfter: 2500 });
    expect(JSON.stringify(errors.mock.calls)).not.toContain('discord.test');
  });

  it('posts kudos to the kudos channel and other feedback to the feedback channel', async () => {
    const sent = hooked();
    const p = await account('Kind Player');
    expect((await p.call('POST', '/api/feedback', { body: { kind: 'kudos', text: 'love the fishing @everyone' } })).data.sent).toBe(true);
    expect((await p.call('POST', '/api/feedback', { body: { kind: 'bug', text: 'fell through the pier' } })).data.sent).toBe(true);
    expect(sent.map((s) => s.to)).toEqual(['kudos', 'feedback']);
    expect(sent[0].body.content).toContain('Kudos from Kind Player (' + p.code + ')');
    expect(sent[0].body.content).not.toContain('@everyone');
    expect(sent.every((s) => JSON.stringify(s.body.allowed_mentions) === '{"parse":[]}')).toBe(true);
    const lone = await account('Lone Kudos', null, { FEEDBACK_WEBHOOK_URL: URLS.feedback });
    await lone.call('POST', '/api/feedback', { body: { kind: 'kudos', text: '' } });
    expect(sent.at(-1).to).toBe('feedback');
  });
});

describe('audit log', () => {
  it('logs staff and admin actions to the logs channel with names and friend codes, never internal ids', async () => {
    const sent = hooked();
    const mod = await account('Log Mod', 'mod'), t = await account('Log Target');
    const act = (path, body) => mod.call('POST', '/api/admin/' + path, { body });
    expect((await act('bans', { code: t.code, action: 'mute', ms: H, reason: 'spam *bold*' })).status).toBe(201);
    expect((await act('kick', { code: t.code })).status).toBeLessThan(300);
    expect((await act('bans', { code: t.code, action: 'unmute' })).status).toBeLessThan(300);
    const key = (path, body) => client(ORIGIN, ALL).call('POST', '/api/admin/' + path, { body, headers: ADMIN });
    expect((await act('bans', { code: t.code, action: 'timeout', ms: H })).status).toBe(201);
    expect((await key('bans', { code: t.code, action: 'unban' })).status).toBeLessThan(300);
    expect((await key('role', { code: t.code, role: 'helper' })).status).toBeLessThan(300);
    expect((await key('sky', { id: 'meteors', mins: 10 })).status).toBeLessThan(300);
    expect((await key('events', { id: 'log-derby', kind: 'derby', name: 'Log Derby', start: Date.now() + 48 * H, mins: 30 })).status).toBeLessThan(300);
    const lines = sent.of('logs').map(logLine);
    expect(sent.every((s) => s.to === 'logs')).toBe(true);
    expect(lines[0]).toBe('**Mute** Log Target (' + t.code + ') · 1 h · spam \\*bold\\* · by Log Mod \\(' + mod.code + ', mod\\)');
    expect(lines[1]).toBe('**Kick** Log Target (' + t.code + ') · by Log Mod \\(' + mod.code + ', mod\\)');
    expect(lines[2]).toMatch(/^\*\*Unmute\*\* Log Target/);
    expect(lines.filter((l) => l.startsWith('**Timeout**'))).toHaveLength(1);
    expect(lines.find((l) => l.startsWith('**Unban**'))).toBe('**Unban** Log Target (' + t.code + ') · by admin key');
    expect(lines.find((l) => l.startsWith('**Role**'))).toBe('**Role** Log Target (' + t.code + ') · player → helper · by admin key');
    expect(lines.find((l) => l.startsWith('**Sky**'))).toMatch(/^\*\*Sky\*\* · meteors · 10 min from <t:\d+:t> · by admin key$/);
    expect(lines.find((l) => l.startsWith('**Event scheduled**'))).toMatch(/event log-derby, kind derby, name Log Derby, .* · by admin key$/);
    const all = JSON.stringify(sent);
    expect(all).not.toContain(t.id);
    expect(all).not.toContain(mod.id);
    expect(all).not.toContain(mod.jar.token);
    expect(all).not.toMatch(/fd00::/);
    expect(sent.every((s) => JSON.stringify(s.body.allowed_mentions) === '{"parse":[]}')).toBe(true);
  });

  it('logs a flagged anomaly once per account, kind and err per window, counts the repeats, and skips kinds not worth a look', async () => {
    const sent = hooked();
    const p = await account('Fast Feet');
    const hooks = { ...env, ...ALL }, now = Date.now();
    await logAnomaly(hooks, p.id, { kind: 'rt_speed', detail: { h: 40, mode: 'walk', ip: '203.0.113.9', n: 3 } }, now);
    await logAnomaly(hooks, p.id, { kind: 'rt_speed', detail: { h: 41, n: 1 } }, now + 1000);
    await logAnomaly(hooks, p.id, { kind: 'rt_chat', detail: { burst: 4, n: 1 } }, now + 2000);
    expect(sent.of('logs').map(logLine)).toEqual(['**Flag · moving too fast** Fast Feet (' + p.code + ') · walking · 40 m in one update · 3 moves refused']);
    await logAnomaly(hooks, p.id, { kind: 'econ', detail: [{ t: 'slots', big: 9e6 }] }, now + 3000);
    expect(sent).toHaveLength(1);
    await logAnomaly(hooks, p.id, { kind: 'econ', detail: [{ t: 'slots', big: 9e6 }] }, now + 3000 + ALERTS.flagGapMs);
    expect(sent).toHaveLength(2);
    await logAnomaly(hooks, p.id, { kind: 'rt_speed', detail: { h: 44, n: 1 } }, now + ALERTS.flagMs + 1);
    expect(sent.of('logs').slice(2).map(logLine)).toEqual(['**Flag · moving too fast** Fast Feet (' + p.code + ') · ×2 in 10 min', '**Flag · moving too fast** Fast Feet (' + p.code + ') · 44 m in one update']);
    expect(JSON.stringify(sent)).not.toContain('203.0.113.9');
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'rt_speed'").bind(p.id).first('n')).toBe(3);
  });

  it('sends lines that need a staff action to #ops, else to the logs channel, and keeps flags and audit lines in #logs', async () => {
    const sent = hooked();
    const p = await account('Ops Seller'), mod = await account('Ops Mod', 'mod'), now = Date.now() + 5e8;
    const r = { id: '0123456789abcdef', seller_id: p.id, item_id: 'poster-1', c: 500 };
    await printAlert({ ...env, ...ALL }, r, ORIGIN);
    await printQueueAlert({ ...env, ...ALL }, 3, now - 30 * H, now);
    await logAnomaly({ ...env, ...ALL }, p.id, { kind: 'econ', detail: [{ t: 'hook', err: 'early' }] }, now);
    expect((await mod.call('POST', '/api/admin/kick', { body: { code: p.code } })).status).toBeLessThan(300);
    expect(sent.map((x) => x.to)).toEqual(['ops', 'ops', 'logs', 'logs']);
    expect(sent[0].body.embeds[0].url).toBe(ORIGIN + '/mod/print/0123456789abcdef');
    await printAlert({ ...env, ...ALL, OPS_WEBHOOK_URL: '' }, r, ORIGIN);
    expect(sent.at(-1).to).toBe('logs');
  });

  it('never fails or holds up the action when the logs webhook is down or hangs', async () => {
    quiet();
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (NAMES[String(url)] ? Promise.reject(new Error('down')) : real(url, init)));
    const mod = await account('Down Mod', 'mod'), t = await account('Down Target');
    expect((await mod.call('POST', '/api/admin/bans', { body: { code: t.code, action: 'mute', ms: H } })).status).toBe(201);
    vi.restoreAllMocks();
    let hung = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (NAMES[String(url)] ? (hung++, new Promise(() => {})) : real(url, init)));
    const waits = [];
    const res = await worker.fetch(new Request(ORIGIN + '/api/admin/kick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: SESSION_COOKIE + '=' + mod.jar.token, 'CF-Connecting-IP': 'fd00::78' },
      body: JSON.stringify({ code: t.code }),
    }), { ...env, ...ALL }, { waitUntil: (p) => waits.push(p), passThroughOnException() {} });
    expect(res.status).toBeLessThan(300);
    expect(hung).toBe(1);
    expect(waits.length).toBeGreaterThanOrEqual(1);
  });
});

describe('chat mirror batching', () => {
  const mirror = (extra = {}) => {
    const t = { now: 1e6 };
    const m = new ChatMirror({ CHAT_WEBHOOK_URL: URLS.chat, ...extra }, null, { clock: () => t.now });
    return { m, t };
  };
  const who = { name: 'Ann', code: 'ANN123' };

  it('sends queued lines as one message with no pings or formatting: player lines as text, system lines as embeds', async () => {
    const sent = hooked();
    const { m } = mirror();
    m.chat(who, 'global', 'world', 'hi @everyone and @here <@123> <@&9> **bold** [x](https://evil.test) `code`');
    m.chat({ name: '**Bo**', code: 'BO4567' }, 'local', 'nest', '# heading\n> quote');
    m.chat(who, 'party', 'world', 'party plan');
    m.chat(who, 'dm', 'world', 'never');
    m.joined('world', [['Cy', 'CY8901']]);
    m.caught('world', { id: 'chinook', name: 'Ann', code: 'ANN123', kg: 9.2, shiny: true });
    expect(sent).toHaveLength(0);
    expect(await m.system.flush()).toBe(true);
    expect(sent).toHaveLength(1);
    const { body } = sent[0];
    expect(sent[0].to).toBe('chat');
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.flags).toBeUndefined();
    const lines = body.content.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('**Ann** (ANN123): hi @\u200beveryone and @\u200bhere <\u200b@\u200b123\\> <\u200b@\u200b&9\\> \\*\\*bold\\*\\* \\[x\\]\\(https:\u200b//evil.test\\) \\`code\\`');
    expect(lines[1]).toBe('**\\*\\*Bo\\*\\*** (BO4567) · nest: \\# heading \\> quote');
    expect(lines[2]).toBe('**Ann** (ANN123) · party: party plan');
    expect(body.embeds).toEqual([
      { color: CHAT_KINDS.join.color, description: '→ **1 joined**: Cy', footer: { text: 'Cy CY8901' } },
      { color: CHAT_KINDS.catch.color, description: '🎣 Ann (ANN123) caught shiny Chinook salmon · 9.2 kg' },
    ]);
    expect(body.content).not.toMatch(/@everyone|@here|<@/);
    expect(mirrorText('a'.repeat(500)).length).toBe(200);
  });

  it('never masks a friend code, whatever letters it holds', () => {
    for (const code of ['NGGRX4G', 'TN6GR3N', '5N69RR7', '47WAA7R']) {
      expect(mirrorWho('Ann', code)).toBe('Ann (' + code + ')');
      const { m } = mirror();
      m.chat({ name: 'Ann', code }, 'global', 'world', 'hi');
      expect([...m.players.lines, ...m.system.lines][0].text).toBe('**Ann** (' + code + '): hi');
    }
  });

  it('flushes at once past CHATMIRROR.lines and keeps every message within the Discord limit', async () => {
    const sent = hooked();
    const { m } = mirror();
    for (let i = 0; i < CHATMIRROR.lines * 3; i++) m.chat(who, 'global', 'world', i + ' ' + 'x'.repeat(CHAT.max));
    expect(sent).toHaveLength(1);
    await until(() => !m.system.busy);
    while (m.system.lines.length) await m.system.flush();
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.every((s) => s.body.content.length <= 2000)).toBe(true);
    expect(sent.flatMap((s) => s.body.content.split('\n'))).toHaveLength(CHATMIRROR.lines * 3);
    clearTimeout(m.system.timer);
  });

  it('drops a failed batch, backs off as Discord says, and caps the queue', async () => {
    quiet();
    let status = 429;
    const sent = hooked(() => (status === 429 ? new Response(JSON.stringify({ retry_after: 30 }), { status }) : status === 500 ? new Response('no', { status }) : new Response(null, { status: 204 })));
    const { m, t } = mirror();
    m.chat(who, 'global', 'world', 'lost to the rate limit');
    expect(await m.system.flush()).toBe(false);
    expect(m.system.lines).toHaveLength(0);
    expect(m.system.until).toBe(t.now + 30000);
    for (let i = 0; i < CHATMIRROR.queue + 50; i++) m.chat(who, 'global', 'world', 'line ' + i);
    expect(sent).toHaveLength(1);
    expect(m.system.lines).toHaveLength(CHATMIRROR.queue);
    expect(await m.system.flush()).toBe(false);
    expect(sent).toHaveLength(1);
    t.now += 30000;
    status = 500;
    expect(await m.system.flush()).toBe(false);
    expect(sent).toHaveLength(2);
    expect(sent[1].body.content.split('\n')[0]).toBe('… 50 lines not mirrored');
    expect(m.system.until).toBe(t.now + CHATMIRROR.backoffMs * 2);
    t.now = m.system.until;
    expect(await m.system.flush()).toBe(false);
    expect(m.system.until).toBe(t.now + CHATMIRROR.backoffMs * 4);
    t.now = m.system.until;
    status = 204;
    expect(await m.system.flush()).toBe(true);
    expect(m.system.fails).toBe(0);
    expect(JSON.stringify(sent)).not.toContain('lost to the rate limit" again');
    clearTimeout(m.system.timer);
  });

  it('queues nothing without CHAT_WEBHOOK_URL, even when the old webhook is set', async () => {
    const sent = hooked();
    const m = new ChatMirror({ DISCORD_WEBHOOK_URL: URLS.old, FEEDBACK_WEBHOOK_URL: URLS.feedback }, null);
    m.chat(who, 'global', 'world', 'hello');
    expect(m.system.lines).toHaveLength(0);
    expect(m.system.timer).toBe(null);
    expect(await m.system.flush()).toBe(false);
    expect(m.players.lines).toHaveLength(0);
    expect(m.players.timer).toBe(null);
    expect(await m.players.flush()).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it('without PLAYER_MESSAGES_WEBHOOK_URL keeps player and system lines in one queue to the chat webhook, as one message', async () => {
    const sent = hooked();
    const { m } = mirror({ DISCORD_WEBHOOK_URL: URLS.old, LOGS_WEBHOOK_URL: URLS.logs });
    m.joined('world', [['Cy', 'CY8901']]);
    m.chat(who, 'global', 'world', 'hello');
    m.caught('world', { id: 'chinook', name: 'Ann', code: 'ANN123' });
    m.chat(who, 'party', 'world', 'plan');
    expect(m.players.lines).toHaveLength(0);
    expect(m.players.timer).toBe(null);
    expect(await m.system.flush()).toBe(true);
    expect(sent.map((x) => x.to)).toEqual(['chat']);
    expect(shown(sent[0].body)).toEqual(['**Ann** (ANN123): hello', '**Ann** (ANN123) · party: plan', '→ **1 joined**: Cy', '🎣 Ann (ANN123) caught Chinook salmon']);
  });

  it('sends player lines to PLAYER_MESSAGES_WEBHOOK_URL and system lines to CHAT_WEBHOOK_URL, escaped alike', async () => {
    const sent = hooked();
    const { m } = mirror({ PLAYER_MESSAGES_WEBHOOK_URL: URLS.players, DISCORD_WEBHOOK_URL: URLS.old });
    m.chat(who, 'global', 'world', 'hi @everyone **bold**');
    m.joined('world', [['Cy', 'CY8901']]);
    m.chat({ name: 'Bo', code: 'BO4567' }, 'local', 'nest', 'near');
    m.caught('world', { id: 'chinook', name: 'Ann', code: 'ANN123' });
    m.chat(who, 'party', 'world', 'plan');
    m.chat(who, 'dm', 'world', 'never');
    expect(sent).toHaveLength(0);
    expect(await m.players.flush()).toBe(true);
    expect(await m.system.flush()).toBe(true);
    expect(sent.map((x) => x.to)).toEqual(['players', 'chat']);
    expect(sent.of('players')[0].content.split('\n')).toEqual(['**Ann** (ANN123): hi @\u200beveryone \\*\\*bold\\*\\*', '**Bo** (BO4567) · nest: near', '**Ann** (ANN123) · party: plan']);
    expect(shown(sent.of('chat')[0])).toEqual(['→ **1 joined**: Cy', '🎣 Ann (ANN123) caught Chinook salmon']);
    expect(sent.every((x) => JSON.stringify(x.body.allowed_mentions) === '{"parse":[]}')).toBe(true);
    expect(sent.of('players')[0].flags).toBe(4);
    expect(sent.of('players')[0].embeds).toBeUndefined();
    expect(JSON.stringify(sent)).not.toContain('never');
    clearTimeout(m.system.timer);
    clearTimeout(m.players.timer);
  });

  it('mirrors player lines alone when only PLAYER_MESSAGES_WEBHOOK_URL is set', async () => {
    const sent = hooked();
    const m = new ChatMirror({ PLAYER_MESSAGES_WEBHOOK_URL: URLS.players, DISCORD_WEBHOOK_URL: URLS.old, LOGS_WEBHOOK_URL: URLS.logs }, null);
    m.joined('world', [['Cy', 'CY8901']]);
    m.caught('world', { id: 'chinook', name: 'Ann', code: 'ANN123' });
    m.chat(who, 'global', 'world', 'hello');
    expect(m.system.lines).toHaveLength(0);
    expect(m.system.timer).toBe(null);
    expect(await m.players.flush()).toBe(true);
    expect(sent.map((x) => x.to)).toEqual(['players']);
    expect(sent[0].body.content).toBe('**Ann** (ANN123): hello');
  });

  it('backs off, caps and batches each webhook apart: a rate limit on one does not hold the other', async () => {
    quiet();
    const limited = { players: true, chat: false };
    const sent = hooked((to) => (limited[to] ? new Response(JSON.stringify({ retry_after: 60 }), { status: 429 }) : new Response(null, { status: 204 })));
    const { m, t } = mirror({ PLAYER_MESSAGES_WEBHOOK_URL: URLS.players });
    m.chat(who, 'global', 'world', 'lost to the rate limit');
    m.joined('world', [['Cy', 'CY8901']]);
    expect(await m.players.flush()).toBe(false);
    expect(m.players.until).toBe(t.now + 60000);
    expect(m.system.until).toBe(0);
    expect(await m.system.flush()).toBe(true);
    expect(sent.of('chat')).toHaveLength(1);
    for (let i = 0; i < CHATMIRROR.queue + 7; i++) m.chat(who, 'global', 'world', 'line ' + i);
    expect(m.players.lines).toHaveLength(CHATMIRROR.queue);
    expect(m.players.dropped).toBe(7);
    expect(sent.of('players')).toHaveLength(1);
    for (let i = 0; i < CHATMIRROR.lines; i++) m.caught('world', { id: 'chinook', name: 'Ann', code: 'ANN123', kg: 4 + i / 2 });
    expect(sent.of('chat')).toHaveLength(2);
    await until(() => !m.system.busy);
    expect(sent.of('chat')[1].embeds).toHaveLength(CHATMIRROR.embeds);
    expect(m.system.lines).toHaveLength(CHATMIRROR.lines - CHATMIRROR.embeds);
    m.system.lines.length = 0;
    expect(m.system.dropped).toBe(0);
    expect(m.system.fails).toBe(0);
    expect(m.players.fails).toBe(1);
    limited.players = false;
    limited.chat = true;
    t.now += 60000;
    m.joined('world', [['Di', 'DI2345']]);
    expect(await m.system.flush()).toBe(false);
    expect(await m.players.flush()).toBe(true);
    expect(sent.of('players')[1].content.split('\n')[0]).toBe('… 7 lines not mirrored');
    expect(m.players.fails).toBe(0);
    expect(m.system.until).toBe(t.now + 60000);
    expect(sent.of('players').every((bd) => !bd.embeds)).toBe(true);
    expect(sent.of('chat').every((bd) => !bd.content)).toBe(true);
    clearTimeout(m.system.timer);
    clearTimeout(m.players.timer);
  });

  it('never waits on Discord: a hung post leaves push instant and later lines queued', async () => {
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (NAMES[String(url)] ? new Promise(() => {}) : real(url, init)));
    const { m } = mirror();
    m.chat(who, 'global', 'world', 'first');
    m.system.flush();
    const t0 = Date.now();
    for (let i = 0; i < 500; i++) m.chat(who, 'global', 'world', 'line ' + i);
    expect(Date.now() - t0).toBeLessThan(200);
    expect(m.system.busy).toBe(true);
    expect(m.system.lines).toHaveLength(CHATMIRROR.queue);
    clearTimeout(m.system.timer);
  });
});

describe('chat mirror in a Region', () => {
  const SILLY = new Set(sillyLines());
  const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
  const queues = (r) => [r.chatMirror.system, r.chatMirror.players];
  const arm = (room, hooks = { CHAT_WEBHOOK_URL: URLS.chat, PLAYER_MESSAGES_WEBHOOK_URL: URLS.players }) => runInDurableObject(region(room), (r) => { r.chatMirror.env = { ...r.chatMirror.env, DISCORD_WEBHOOK_URL: URLS.old, LOGS_WEBHOOK_URL: URLS.logs, FEEDBACK_WEBHOOK_URL: URLS.feedback, ...hooks }; });
  const still = (room) => runInDurableObject(region(room), (r) => { for (const q of queues(r)) { clearTimeout(q.timer); q.timer = null; q.lines.length = 0; } });
  const flush = (room) => runInDurableObject(region(room), async (r) => { for (const q of queues(r)) { while (q.lines.length) await q.flush(); clearTimeout(q.timer); q.timer = null; } });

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
    await until(() => p.text.find((m) => m[0] === 'w'));
    p.say = (text, scope) => ws.send(JSON.stringify([0, scope ? ['e', 'chat', text, scope] : ['e', 'chat', text]]));
    p.party = (op, ...args) => ws.send(JSON.stringify([0, ['e', 'party', [op, ...args]]]));
    p.local = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
    p.global = () => p.pres.filter((m) => m[0] === 'g').map((m) => m[2]);
    p.partyState = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'state').at(-1)?.[1][2];
    ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null, 1]]));
    pws.send(JSON.stringify(['p', room, x, z, 0]));
    await until(() => p.partyState());
    return p;
  }

  it('mirrors Global, Nearby and Party lines to the player webhook as they were read, joins to the chat webhook, and never a direct message or a dropped line', async () => {
    const sent = hooked();
    const room = 'mirror-room';
    await arm(room);
    const a = await player(room, 'Mira'), b = await player(room, 'Bex', 5, 0);
    a.say('nearby hello @everyone');
    await until(() => b.local().length === 1);
    a.say('you fucking suck, kill yourself');
    await until(() => b.local().length === 2);
    const said = b.local()[1];
    expect(SILLY.has(said)).toBe(true);
    a.say('global hello', 'global');
    await until(() => b.global().length === 1);
    a.party('invite', b.code);
    await until(() => b.text.some((m) => m[1]?.[2]?.t === 'invite'));
    b.party('yes', a.code);
    await until(() => b.partyState()?.id);
    b.say('party hello', 'party');
    await until(() => a.text.some((m) => m[1]?.[2]?.t === 'say'));
    expect((await a.c.call('POST', '/api/friends', { body: { action: 'add', code: b.code } })).status).toBeLessThan(300);
    expect((await b.c.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } })).status).toBeLessThan(300);
    const dm = await client(ORIGIN, ALL);
    dm.jar.token = a.c.jar.token;
    expect((await dm.call('POST', '/api/messages', { body: { to: b.code, body: 'secret direct message' } })).status).toBe(201);
    await until(() => runInDurableObject(region(room), (r) => r.chatMirror.system.lines.some((l) => l.k === 'join')), 5000);
    await flush(room);
    const system = sent.of('chat').flatMap(shown);
    const lines = sent.of('players').flatMap(shown);
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => /^\*\*(Mira|Bex)\*\* \(\w+\)( · (party|mirror\\-room))?: /.test(l))).toBe(true);
    expect(system.length).toBeGreaterThan(0);
    expect(system.every((l) => /^(→|🎣|★) /.test(l))).toBe(true);
    expect(lines).toContain('**Mira** (' + a.code + ') · mirror\\-room: nearby hello @\u200beveryone');
    expect(lines).toContain('**Mira** (' + a.code + ') · mirror\\-room: ' + mirrorText(said));
    expect(lines).toContain('**Mira** (' + a.code + '): global hello');
    expect(lines).toContain('**Bex** (' + b.code + ') · party: party hello');
    expect(system).toContain('→ **2 joined** · mirror\\-room: Mira, Bex');
    const all = JSON.stringify(sent);
    expect(all).not.toContain('secret direct message');
    expect(all).not.toContain('kill yourself');
    expect(all).not.toContain(a.id);
    expect(sent.every((s) => (s.to === 'chat' || s.to === 'players') && JSON.stringify(s.body.allowed_mentions) === '{"parse":[]}')).toBe(true);
  }, 15000);

  it('without PLAYER_MESSAGES_WEBHOOK_URL mirrors a Region\'s player lines to the chat webhook as before, and never a direct message', async () => {
    const sent = hooked();
    const room = 'mirror-one-hook';
    await arm(room, { CHAT_WEBHOOK_URL: URLS.chat, PLAYER_MESSAGES_WEBHOOK_URL: '' });
    const a = await player(room, 'Uma'), b = await player(room, 'Val', 5, 0);
    a.say('nearby one hook');
    await until(() => b.local().length === 1);
    a.say('global one hook', 'global');
    await until(() => b.global().length === 1);
    expect((await a.c.call('POST', '/api/friends', { body: { action: 'add', code: b.code } })).status).toBeLessThan(300);
    expect((await b.c.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } })).status).toBeLessThan(300);
    const dm = await client(ORIGIN, ALL);
    dm.jar.token = a.c.jar.token;
    expect((await dm.call('POST', '/api/messages', { body: { to: b.code, body: 'secret direct message' } })).status).toBe(201);
    await until(() => runInDurableObject(region(room), (r) => r.chatMirror.system.lines.some((l) => l.k === 'join')), 5000);
    expect(await runInDurableObject(region(room), (r) => r.chatMirror.players.lines.length)).toBe(0);
    await flush(room);
    const lines = sent.of('chat').flatMap(shown);
    expect(lines).toContain('**Uma** (' + a.code + ') · mirror\\-one\\-hook: nearby one hook');
    expect(lines).toContain('**Uma** (' + a.code + '): global one hook');
    expect(lines).toContain('→ **2 joined** · mirror\\-one\\-hook: Uma, Val');
    expect(sent.every((s) => s.to === 'chat')).toBe(true);
    expect(JSON.stringify(sent)).not.toContain('secret direct message');
  }, 15000);

  it('delivers chat as usual while the chat webhook hangs or fails', async () => {
    quiet();
    const real = globalThis.fetch;
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (NAMES[String(url)] ? (calls++ % 2 ? Promise.reject(new Error('down')) : new Promise(() => {})) : real(url, init)));
    const room = 'mirror-down';
    await arm(room, { CHAT_WEBHOOK_URL: URLS.chat, PLAYER_MESSAGES_WEBHOOK_URL: '' });
    const a = await player(room, 'Dee'), b = await player(room, 'Eli', 5, 0);
    a.say('one');
    await until(() => b.local().length === 1);
    await runInDurableObject(region(room), (r) => { r.chatMirror.system.flush(); });
    a.say('two');
    b.say('three');
    await until(() => b.local().length === 2 && a.local().length === 1);
    expect(b.local()).toEqual(['one', 'two']);
    expect(calls).toBe(1);
    await still(room);
  });
});
