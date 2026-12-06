import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { client } from './helpers.js';
import { FEEDBACK } from '../../src/net/protocol.js';
import { escapeDiscord, retryFeedback } from '../feedback.js';

const HOOK = 'https://discord.test/api/webhooks/1/abc';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const CTX = { sha: 'abcdef1234567', tier: 'high', dev: 'desktop', gpu: 'ANGLE (Apple M4)', state: 'walk', place: 'Nest', room: 'world', pos: [12.34, 5, -7.89], view: '1280x800' };

const hooked = (respond = () => new Response(null, { status: 204 })) => {
  const sent = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url) !== HOOK) return real(url, init);
    sent.push(JSON.parse(init.body));
    return respond();
  });
  return sent;
};

async function player(name = 'Feedback Fan', overrides = { FEEDBACK_WEBHOOK_URL: HOOK }) {
  const c = client(undefined, overrides);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('PUT', '/api/profile', { body: { name } });
  return c;
}
const send = (c, body, headers) => c.call('POST', '/api/feedback', { body, headers });
const row = (id) => env.DB.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first();

afterEach(() => vi.restoreAllMocks());

describe('POST /api/feedback', () => {
  it('needs a session', async () => {
    const r = await client().call('POST', '/api/feedback', { body: { text: 'hi' } });
    expect(r.status).toBe(401);
  });

  it('stores the item, then forwards one embed that parses no mentions', async () => {
    const sent = hooked();
    const c = await player();
    const r = await send(c, { text: 'The bus clips through the Nest', kind: 'bug', ctx: CTX });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ ok: true, sent: true });
    const stored = await row(r.data.id);
    expect(stored).toMatchObject({ account_id: c.id, kind: 'bug', text: 'The bus clips through the Nest', tries: 0 });
    expect(stored.sent_at).toBeGreaterThan(0);
    expect(JSON.parse(stored.ctx)).toMatchObject({ sha: 'abcdef123456', tier: 'high', dev: 'desktop', room: 'world', pos: [12.3, 5, -7.9] });
    expect(sent).toHaveLength(1);
    expect(sent[0].allowed_mentions).toEqual({ parse: [] });
    const [embed] = sent[0].embeds;
    expect(embed.title).toBe('Bug');
    expect(embed.fields.find((f) => f.name === 'Player').value).toMatch(/^Feedback Fan \([A-Z0-9]+\)$/);
    expect(embed.fields.find((f) => f.name === 'Build').value).toBe('abcdef123456');
  });

  it('strips mentions and markdown links from what the player typed', async () => {
    const sent = hooked();
    const c = await player();
    const text = '@everyone @here <@123456> <@&42> [free coins](https://evil.test) **loud** # Heading';
    const r = await send(c, { text, kind: 'idea', ctx: { ...CTX, place: '@everyone [x](https://evil.test)' } });
    expect(r.status).toBe(201);
    const [embed] = sent[0].embeds;
    const d = embed.description;
    expect(d).not.toMatch(/(^|[^\u200b])@(everyone|here)/);
    expect(d).not.toMatch(/<@&?\d/);
    expect(d).not.toMatch(/(^|[^\\])\[[^\]]*\]\(/);
    expect(d).toContain('\\[free coins\\]\\(https://evil.test\\)');
    expect(d).toContain('\\*\\*loud\\*\\*');
    expect(d).toContain('@\u200beveryone');
    const where = embed.fields.find((f) => f.name === 'Where').value;
    expect(where).toContain('@\u200beveryone');
    expect(where).not.toMatch(/(^|[^\\])\[/);
    expect((await row(r.data.id)).text).toBe(text);
  });

  it('stores kudos with no text and posts one short line, under the same rate limit', async () => {
    const sent = hooked();
    const c = await player('Kudos Kai');
    const r = await send(c, { kind: 'kudos', ctx: CTX });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ ok: true, sent: true });
    expect(await row(r.data.id)).toMatchObject({ account_id: c.id, kind: 'kudos', text: '', tries: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].allowed_mentions).toEqual({ parse: [] });
    expect(sent[0].embeds).toBeUndefined();
    expect(sent[0].content).toMatch(/^👍 Kudos from Kudos Kai \([A-Z0-9]+\)$/);
    const noted = await send(c, { kind: 'kudos', text: 'Love the @everyone bus' });
    expect(noted.status).toBe(201);
    expect(sent[1].content).toMatch(/^👍 Kudos from Kudos Kai \([A-Z0-9]+\)\nLove the @\u200beveryone bus$/);
    expect((await row(noted.data.id)).text).toBe('Love the @everyone bus');
    expect((await send(c, { text: '' })).data.error).toBe('empty');
    expect((await send(c, { kind: 'kudos' })).status).toBe(201);
    const over = await send(c, { kind: 'kudos' });
    expect(over.status).toBe(429);
    expect(over.data.error).toBe('rate_limited');
    expect(sent).toHaveLength(3);
  });

  it('escapes every markdown character Discord reads', () => {
    expect(escapeDiscord('a_b*c~d`e|f>g#h-i\\j')).toBe('a\\_b\\*c\\~d\\`e\\|f\\>g\\#h\\-i\\\\j');
    expect(escapeDiscord('<@1>')).toBe('<\u200b@\u200b1\\>');
  });

  it('limits the text and the body size', async () => {
    hooked();
    const c = await player();
    expect((await send(c, { text: '   ' })).data.error).toBe('empty');
    const long = await send(c, { text: 'x'.repeat(FEEDBACK.max + 1) });
    expect(long.status).toBe(413);
    expect(long.data.error).toBe('too_long');
    const big = await send(c, { text: 'ok', ctx: { ...CTX, gpu: 'g'.repeat(FEEDBACK.bytes) } });
    expect(big.status).toBe(413);
    expect(big.data.error).toBe('too_large');
    const max = await send(c, { text: 'y'.repeat(FEEDBACK.max), kind: 'nonsense' });
    expect(max.status).toBe(201);
    expect((await row(max.data.id)).kind).toBe('other');
  });

  it('rate-limits per account and per IP', async () => {
    hooked();
    const c = await player();
    for (let i = 0; i < FEEDBACK.burst; i++) expect((await send(c, { text: 'note ' + i })).status).toBe(201);
    const over = await send(c, { text: 'one more' });
    expect(over.status).toBe(429);
    expect(over.data.error).toBe('rate_limited');
    expect(over.data.retryAt).toBeGreaterThan(Date.now());
    const sameIp = await player('Second Tab');
    const ip = { 'CF-Connecting-IP': 'fd00::fb:1' };
    for (let i = 0; i < FEEDBACK.burst; i++) expect((await send(sameIp, { text: 'from ip ' + i }, ip)).status).toBe(201);
    const fresh = await player('Same Room');
    expect((await send(fresh, { text: 'shared ip' }, ip)).status).toBe(429);
    expect((await send(fresh, { text: 'own ip' })).status).toBe(201);
    await env.DB.prepare('UPDATE feedback SET at = at - ? WHERE account_id = ?').bind(FEEDBACK.ms, c.id).run();
    expect((await send(c, { text: 'later' })).status).toBe(201);
  });

  it('keeps the item when Discord fails and the cron sends it later', async () => {
    let up = false;
    const sent = hooked(() => new Response(up ? null : 'down', { status: up ? 204 : 500 }));
    const c = await player();
    const r = await send(c, { text: 'Discord is down' });
    expect(r.status).toBe(201);
    expect(r.data.sent).toBe(false);
    expect(await row(r.data.id)).toMatchObject({ sent_at: null, tries: 1 });
    up = true;
    await retryFeedback({ ...env, FEEDBACK_WEBHOOK_URL: HOOK });
    expect((await row(r.data.id)).sent_at).toBeGreaterThan(0);
    expect(sent.filter((p) => p.embeds[0].description === 'Discord is down')).toHaveLength(2);
  });

  it('only stores when the webhook secret is missing', async () => {
    const sent = hooked();
    const c = await player('No Hook', {});
    const r = await send(c, { text: 'no webhook' });
    expect(r.status).toBe(201);
    expect(r.data.sent).toBe(false);
    expect(sent).toHaveLength(0);
    expect(await row(r.data.id)).toMatchObject({ text: 'no webhook', tries: 0, sent_at: null });
  });
});

describe('GET /api/admin/feedback', () => {
  it('lists feedback for the admin key only', async () => {
    hooked();
    const c = await player('Reader Rae');
    await send(c, { text: 'for the admin', kind: 'idea', ctx: CTX });
    expect((await client().call('GET', '/api/admin/feedback')).status).toBe(404);
    expect((await c.call('GET', '/api/admin/feedback')).status).toBe(403);
    const r = await client().call('GET', '/api/admin/feedback?kind=idea', { headers: ADMIN });
    expect(r.status).toBe(200);
    const mine = r.data.items.find((i) => i.account_id === c.id);
    expect(mine).toMatchObject({ kind: 'idea', text: 'for the admin', name: 'Reader Rae' });
    expect(mine.ctx.tier).toBe('high');
    expect(r.data.items.every((i) => i.kind === 'idea')).toBe(true);
  });
});
