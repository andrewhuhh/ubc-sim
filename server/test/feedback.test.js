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
    expect(d).toContain('\\[free coins\\]\\(https:\u200b//evil.test\\)');
    expect(JSON.stringify(embed.fields)).not.toContain('https://');
    expect(d).toContain('\\*\\*loud\\*\\*');
    expect(d).toContain('@\u200beveryone');
    const where = embed.fields.find((f) => f.name === 'Where').value;
    expect(where).toContain('@\u200beveryone');
    expect(where).not.toMatch(/(^|[^\\])\[/);
    expect((await row(r.data.id)).text).toBe(text);
  });

  it('links only the submitted record for an admin session without changing it', async () => {
    const sent = hooked();
    const c = await player();
    const { id } = (await send(c, { kind: 'other', text: 'First' })).data;
    await send(c, { kind: 'other', text: 'Second' });
    const path = '/api/admin/feedback?id=' + id;
    const [card] = sent[0].embeds;
    expect(card.url).toBe('https://ubcsim.ca' + path);
    expect(card.fields.map((f) => f.name)).not.toContain('GPU');
    expect((await client().call('GET', path)).status).toBe(404);
    expect((await c.call('GET', path)).status).toBe(403);
    await env.DB.prepare("UPDATE accounts SET role = 'admin' WHERE id = ?").bind(c.id).run();
    const before = await row(id);
    expect((await c.call('GET', path)).data.items.map((r) => r.id)).toEqual([id]);
    expect(await row(id)).toEqual(before);
    expect((await c.call('GET', path + 'x')).status).toBe(400);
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
    expect(sent[0].flags).toBe(4);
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

  it('stores a campus fix with the place the player named beside where they stood', async () => {
    const sent = hooked();
    const c = await player();
    const r = await send(c, { text: 'The bus loop moved north of here', kind: 'campus', ctx: { ...CTX, spot: '  Gordon [Shrum](https://evil.test) Building ' + 'x'.repeat(200) } });
    expect(r.status).toBe(201);
    const stored = await row(r.data.id);
    expect(stored.kind).toBe('campus');
    const ctx = JSON.parse(stored.ctx);
    expect(ctx).toMatchObject({ place: 'Nest', pos: [12.3, 5, -7.9] });
    expect(ctx.spot).toHaveLength(FEEDBACK.spot);
    expect(ctx.spot.startsWith('Gordon [Shrum]')).toBe(true);
    const [embed] = sent[0].embeds;
    expect(embed.title).toBe('Campus fix');
    const where = embed.fields.find((f) => f.name === 'Where').value;
    expect(where).toContain('Gordon \\[Shrum\\]');
    expect(where).toContain('Nest');
    expect(where).not.toMatch(/(^|[^\\])\[/);
    expect((await send(c, { kind: 'campus', ctx: CTX })).data.error).toBe('empty');
    const listed = await client().call('GET', '/api/admin/feedback?kind=campus', { headers: ADMIN });
    expect(listed.data.items.map((i) => i.id)).toContain(r.data.id);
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

const admin = client();
const A = (method, path, body) => admin.call(method, path, { body, headers: ADMIN });
let codes = 0;
const code = () => 'TST-' + (1000 + codes++) + Math.floor(Math.random() * 90 + 10);
const seed = async (text = 'A bug', { account = crypto.randomUUID(), kind = 'bug', at = Date.now() } = {}) =>
  (await env.DB.prepare("INSERT INTO feedback (at, account_id, kind, text, ctx) VALUES (?, ?, ?, ?, '{}') RETURNING id").bind(at, account, kind, text).first()).id;

describe('feedback status', () => {
  it('starts new and lists the triage fields', async () => {
    const id = await seed('fresh one');
    const r = await A('GET', '/api/admin/feedback?status=new');
    expect(r.status).toBe(200);
    expect(r.data.items.find((i) => i.id === id)).toMatchObject({ status: 'new', issue: null, fixed_in: null, triaged_at: null, resolved_at: null, note: null });
  });

  it('marks one item and validates every field', async () => {
    const id = await seed();
    expect((await client().call('POST', '/api/admin/feedback/' + id, { body: { status: 'spam' } })).status).toBe(404);
    expect((await A('POST', '/api/admin/feedback/' + id, { status: 'done' })).data.error).toBe('bad_status');
    expect((await A('POST', '/api/admin/feedback/' + id, { issue: 'not an issue' })).data.error).toBe('bad_issue');
    expect((await A('POST', '/api/admin/feedback/' + id, { fixed_in: 'main' })).data.error).toBe('bad_fixed_in');
    expect((await A('POST', '/api/admin/feedback/' + id, { note: 'x'.repeat(501) })).data.error).toBe('bad_note');
    expect((await A('POST', '/api/admin/feedback/' + id, { owner: 'me' })).data).toMatchObject({ error: 'bad_field', field: 'owner' });
    expect((await A('POST', '/api/admin/feedback/' + id, {})).data.error).toBe('empty');
    expect((await A('POST', '/api/admin/feedback/' + id, { status: 'duplicate' })).data.error).toBe('needs_issue');
    expect((await A('POST', '/api/admin/feedback/99999999', { status: 'spam' })).status).toBe(404);
    const issue = code();
    const r = await A('POST', '/api/admin/feedback/' + id, { issue: issue.toLowerCase(), note: '  repro on  touch ' });
    expect(r.status).toBe(200);
    expect(r.data.item).toMatchObject({ id, status: 'triaged', issue, note: 'repro on touch', resolved_at: null });
    expect(r.data.item.triaged_at).toBeGreaterThan(0);
    const fixed = await A('POST', '/api/admin/feedback/' + id, { status: 'fixed', fixed_in: '720 ABCDEF1' });
    expect(fixed.data.item).toMatchObject({ status: 'fixed', fixed_in: '#720 abcdef1', triaged_at: r.data.item.triaged_at });
    expect(fixed.data.item.resolved_at).toBeGreaterThan(0);
    const back = await A('POST', '/api/admin/feedback/' + id, { status: 'new', issue: null });
    expect(back.data.item).toMatchObject({ status: 'new', issue: null, triaged_at: null, resolved_at: null });
  });

  it('filters by status, kind, issue and days', async () => {
    const issue = code();
    const [a, b, c, old] = [await seed('a'), await seed('b', { kind: 'idea' }), await seed('c'), await seed('old', { at: Date.now() - 40 * 864e5 })];
    await A('POST', '/api/admin/feedback', { items: [{ id: a, issue }, { id: b, status: 'wontfix' }, { id: c, status: 'spam' }] });
    const ids = async (q) => (await A('GET', '/api/admin/feedback?limit=500&' + q)).data.items.map((i) => i.id);
    expect(await ids('status=open')).toContain(a);
    expect(await ids('status=open')).not.toContain(b);
    expect(await ids('status=new')).not.toContain(a);
    expect(await ids('status=wontfix')).toEqual(expect.arrayContaining([b]));
    expect(await ids('status=all&kind=idea')).toContain(b);
    expect(await ids('kind=idea')).not.toContain(a);
    expect(await ids('issue=' + issue)).toEqual([a]);
    expect(await ids('days=30')).not.toContain(old);
    expect(await ids('days=60')).toContain(old);
    expect((await A('GET', '/api/admin/feedback?status=closed')).data.error).toBe('bad_status');
    expect((await A('GET', '/api/admin/feedback?kind=rant')).data.error).toBe('bad_kind');
  });

  it('marks many in one call, all or none, and a second link to an issue is a duplicate', async () => {
    const issue = code(), [a, b, c] = [await seed('x'), await seed('y'), await seed('z')];
    const bad = await A('POST', '/api/admin/feedback', { items: [{ id: a, issue }, { id: b, status: 'nope' }] });
    expect(bad.status).toBe(400);
    expect((await row(a)).status).toBe('new');
    expect((await A('POST', '/api/admin/feedback', { items: [{ id: a, status: 'spam' }, { id: a, status: 'new' }] })).data.error).toBe('repeated_id');
    expect((await A('POST', '/api/admin/feedback', { items: [] })).data.error).toBe('bad_items');
    expect((await A('POST', '/api/admin/feedback', { items: Array.from({ length: 101 }, (_, i) => ({ id: i + 1, status: 'spam' })) })).data.error).toBe('bad_items');
    const r = await A('POST', '/api/admin/feedback', { items: [{ id: a, issue }, { id: b, issue }] });
    expect(r.data.updated).toBe(2);
    expect(r.data.items.map((i) => [i.id, i.status, i.issue])).toEqual([[a, 'triaged', issue], [b, 'duplicate', issue]]);
    expect((await A('POST', '/api/admin/feedback/' + c, { issue })).data.item.status).toBe('duplicate');
    expect((await A('POST', '/api/admin/feedback/' + c, { issue, status: 'triaged' })).data.item.status).toBe('triaged');
  });

  it('fixes every open item on an issue at once and groups by issue', async () => {
    const issue = code(), p1 = crypto.randomUUID();
    const [a, b, c, d] = [await seed('one', { account: p1 }), await seed('two', { account: p1 }), await seed('three'), await seed('four')];
    await A('POST', '/api/admin/feedback', { items: [{ id: a, issue }, { id: b, issue }, { id: c, issue }, { id: d, issue, status: 'spam' }] });
    const g = (await A('GET', '/api/admin/feedback?group=issue&issue=' + issue)).data.groups;
    expect(g).toEqual([expect.objectContaining({ issue, n: 4, players: 3, open: 3, fixed: 0, ids: [a, b, c, d] })]);
    expect((await A('POST', '/api/admin/feedback', { issue, set: { issue: 'X-1' } })).data).toMatchObject({ error: 'bad_field', field: 'issue' });
    const r = await A('POST', '/api/admin/feedback', { issue, set: { status: 'fixed', fixed_in: '#721' } });
    expect(r.data.updated).toBe(3);
    expect(r.data.items.every((i) => i.status === 'fixed' && i.fixed_in === '#721')).toBe(true);
    expect((await row(d)).status).toBe('spam');
    const after = (await A('GET', '/api/admin/feedback?group=issue&status=all')).data.groups.find((x) => x.issue === issue);
    expect(after).toMatchObject({ open: 0, fixed: 3 });
    expect((await A('POST', '/api/admin/feedback', { issue, set: { status: 'fixed' } })).data.updated).toBe(0);
  });
});

describe('POST /api/feedback/fixed', () => {
  const ON = { FEEDBACK_NOTIFY: '1' };

  it('tells the player once per fixed item, never for spam or wontfix', async () => {
    hooked();
    const c = await player('Fixed Fran', { FEEDBACK_WEBHOOK_URL: HOOK, ...ON });
    const long = 'The bus clips straight through the Nest   when it turns left at night';
    const [a, b, s, w] = [await seed(long, { account: c.id }), await seed('Doors stick', { account: c.id, kind: 'idea' }), await seed('spam', { account: c.id }), await seed('nah', { account: c.id })];
    await A('POST', '/api/admin/feedback', { items: [{ id: s, status: 'spam' }, { id: w, status: 'wontfix' }, { id: b, status: 'triaged' }, { id: a, status: 'fixed', fixed_in: '#720' }] });
    const first = await c.call('POST', '/api/feedback/fixed');
    expect(first.status).toBe(200);
    expect(first.data.items).toEqual([{ id: a, kind: 'bug', text: 'The bus clips straight through the Nest…' }]);
    expect((await c.call('POST', '/api/feedback/fixed')).data.items).toEqual([]);
    await A('POST', '/api/admin/feedback/' + a, { status: 'triaged' });
    await A('POST', '/api/admin/feedback/' + a, { status: 'fixed' });
    await A('POST', '/api/admin/feedback/' + b, { status: 'fixed' });
    expect((await c.call('POST', '/api/feedback/fixed')).data.items).toEqual([{ id: b, kind: 'idea', text: 'Doors stick' }]);
    expect((await c.call('POST', '/api/feedback/fixed')).data.items).toEqual([]);
    expect((await row(s)).notified_at).toBeNull();
    expect((await row(w)).notified_at).toBeNull();
  });

  it('is off without FEEDBACK_NOTIFY and leaves items untold', async () => {
    hooked();
    const off = await player('Quiet Quinn');
    const id = await seed('fixed while off', { account: off.id });
    await A('POST', '/api/admin/feedback/' + id, { status: 'fixed' });
    expect((await off.call('POST', '/api/feedback/fixed')).data.items).toEqual([]);
    expect((await row(id)).notified_at).toBeNull();
    expect((await client().call('POST', '/api/feedback/fixed')).status).toBe(401);
  });

  it('skips fixes older than 30 days', async () => {
    hooked();
    const c = await player('Late Lee', { FEEDBACK_WEBHOOK_URL: HOOK, ...ON });
    const id = await seed('ancient', { account: c.id });
    await A('POST', '/api/admin/feedback/' + id, { status: 'fixed' });
    await env.DB.prepare('UPDATE feedback SET resolved_at = resolved_at - ? WHERE id = ?').bind(31 * 864e5, id).run();
    expect((await c.call('POST', '/api/feedback/fixed')).data.items).toEqual([]);
  });
});
