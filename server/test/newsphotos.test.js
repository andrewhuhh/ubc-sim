import { env } from 'cloudflare:test';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { client } from './helpers.js';
import { NEWSPHOTO } from '../../src/net/protocol.js';
import { weekStart, weekKey } from '../../src/net/topsclock.js';
import { snapshot } from '../tops.js';

const ORIGIN = 'https://ubcsim.test';
const OPS = 'https://discord.test/ops', LOGS = 'https://discord.test/logs';
const HOOKS = { OPS_WEBHOOK_URL: OPS, LOGS_WEBHOOK_URL: LOGS };
const KEY = { Authorization: 'Bearer ' + env.ADMIN_KEY };
afterEach(() => vi.restoreAllMocks());

/** The smallest bytes imageOf reads as a JPEG of w x h, as base64. */
const jpeg = (w = 1600, h = 900) => btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, ...new Array(16).fill(0)));
let codes = 0;
const row = (id) => env.DB.prepare('SELECT * FROM newsletter_photos WHERE id = ?').bind(id).first();

/** Discord webhook bodies, by channel; every test catches them so nothing leaves the runtime. */
let sent;
beforeEach(() => {
  sent = { ops: [], logs: [] };
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url) === OPS) sent.ops.push(JSON.parse(init.body));
    else if (String(url) === LOGS) sent.logs.push(JSON.parse(init.body));
    else return real(url, init);
    return new Response(null, { status: 204 });
  });
});
const hooked = () => sent;

/** A signed-in player NEWSPHOTO.age old (or { age } ms), with a role when given. */
async function player(name, { role = null, age = NEWSPHOTO.age + 60e3, email = true } = {}) {
  const p = client(ORIGIN, HOOKS);
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await env.DB.prepare('UPDATE accounts SET email = ?, role = ?, created_at = ? WHERE id = ?').bind(email ? p.id + '@test.ubc' : null, role, Date.now() - age, p.id).run();
  p.code = 'NP' + String(++codes).padStart(5, '0');
  await env.DB.prepare('UPDATE accounts SET code = ? WHERE id = ?').bind(p.code, p.id).run();
  p.send = (body = {}) => p.call('POST', '/api/photos', { body: { image: jpeg(), consent: true, ...body } });
  p.mine = async () => (await p.call('GET', '/api/photos/mine')).data;
  p.withdraw = (id) => p.call('POST', '/api/photos/withdraw', { body: { id } });
  p.act = (body) => p.call('POST', '/api/admin/photos', { body });
  p.gallery = async (q = '') => p.call('GET', '/api/admin/photos' + q);
  return p;
}
/** Moves a player's photos back past the hourly gap. */
const later = (p) => env.DB.prepare('UPDATE newsletter_photos SET created_at = created_at - ? WHERE account_id = ?').bind(NEWSPHOTO.gap + 1000, p.id).run();

describe('who can send a photo', () => {
  it('lets an established player send one and shows it as theirs', async () => {
    const p = await player('Shutter');
    expect(await p.mine()).toMatchObject({ can: true, left: NEWSPHOTO.week, photos: [] });
    const r = await p.send({ caption: '  Sunset at   Wreck Beach ' });
    expect(r.status).toBe(201);
    expect(r.data.photo).toMatchObject({ state: 'pending', caption: 'Sunset at Wreck Beach', week: weekKey(weekStart(Date.now())) });
    const stored = await row(r.data.photo.id);
    expect(stored).toMatchObject({ account_id: p.id, mime: 'image/jpeg', w: 1600, h: 900, state: 'pending' });
    expect((await p.mine()).photos.map((x) => x.id)).toEqual([r.data.photo.id]);
  });

  it('needs the consent', async () => {
    const p = await player('Noconsent');
    expect((await p.send({ consent: undefined })).data.error).toBe('consent');
  });

  it('refuses a new account, a muted one, a VPN guest, one with a recent offence, and banned or timed-out ones', async () => {
    const young = await player('Young', { age: NEWSPHOTO.age - 60e3 });
    expect((await young.send()).data).toMatchObject({ error: 'not_eligible', why: 'new' });
    expect(await young.mine()).toMatchObject({ can: false, why: 'new' });

    const muted = await player('Muted');
    await env.DB.prepare("INSERT INTO bans (account_id, kind, reason, issued_at, expires_at) VALUES (?, 'mute', 'x', ?, ?)").bind(muted.id, Date.now(), Date.now() + 3600e3).run();
    expect((await muted.send()).data).toMatchObject({ error: 'not_eligible', why: 'muted' });

    const vpn = await player('Tunnel', { email: false });
    await env.DB.prepare('UPDATE sessions SET vpn = 1 WHERE account_id = ?').bind(vpn.id).run();
    expect((await vpn.send()).data).toMatchObject({ error: 'not_eligible', why: 'vpn' });
    const signed = await player('Tunnel2');
    await env.DB.prepare('UPDATE sessions SET vpn = 1 WHERE account_id = ?').bind(signed.id).run();
    expect((await signed.send()).status).toBe(201);

    const rude = await player('Rude');
    await env.DB.prepare("INSERT INTO offences (account_id, kind, points, at) VALUES (?, 'slur', 4, ?)").bind(rude.id, Date.now() - 6 * 86400e3).run();
    expect((await rude.send()).data).toMatchObject({ error: 'not_eligible', why: 'offence' });
    const old = await player('Reformed');
    await env.DB.prepare("INSERT INTO offences (account_id, kind, points, at) VALUES (?, 'slur', 4, ?)").bind(old.id, Date.now() - NEWSPHOTO.clean - 60e3).run();
    await env.DB.prepare("INSERT INTO offences (account_id, kind, points, at) VALUES (?, 'report', 0, ?)").bind(old.id, Date.now()).run();
    expect((await old.send()).status).toBe(201);

    for (const [name, reason] of [['Banned', 'ban'], ['Timedout', 'timeout']]) {
      const b = await player(name);
      await env.DB.prepare("INSERT INTO bans (account_id, kind, reason, issued_at, expires_at) VALUES (?, 'ban', ?, ?, ?)").bind(b.id, reason, Date.now(), Date.now() + 3600e3).run();
      const r = await b.send();
      expect(r.status).toBe(403);
      expect(r.data.error).toBe('banned');
    }
  });

  it('allows one an hour and NEWSPHOTO.week a week, shared by accounts on one device', async () => {
    const a = await player('Rapid'), alt = await player('RapidAlt'), stranger = await player('Stranger');
    await env.DB.prepare("UPDATE sessions SET device = 'dev-photo' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-else' WHERE account_id = ?").bind(stranger.id).run();
    expect((await a.send()).status).toBe(201);
    const hour = await a.send();
    expect(hour.data).toMatchObject({ error: 'not_eligible', why: 'hour' });
    expect(hour.data.next).toBeGreaterThan(Date.now());
    await later(a);
    expect((await a.send()).status).toBe(201);
    expect((await alt.mine()).left).toBe(NEWSPHOTO.week - 2);
    expect((await alt.send()).status).toBe(201);
    await later(a);
    expect((await a.send()).data).toMatchObject({ error: 'not_eligible', why: 'week' });
    expect(await alt.mine()).toMatchObject({ can: false, why: 'week', left: 0 });
    expect((await stranger.send()).status).toBe(201);
  });

  it('checks the image like a poster: type, size and dimensions', async () => {
    const p = await player('Pixels');
    expect((await p.send({ image: btoa('not an image at all, just some text') })).data.error).toBe('bad_image');
    expect((await p.send({ image: jpeg(NEWSPHOTO.w + 1, 900) })).data.error).toBe('bad_image');
    expect((await p.send({ image: 'A'.repeat(Math.ceil((NEWSPHOTO.bytes * 4) / 3) + 8) })).data.error).toBe('bad_image');
    expect((await p.send({ image: jpeg(NEWSPHOTO.w, NEWSPHOTO.h) })).status).toBe(201);
  });
});

describe('captions', () => {
  it('pass through safeText, mask swears and refuse links and anything past the limit', async () => {
    const p = await player('Captioner');
    expect((await p.send({ caption: 'x'.repeat(NEWSPHOTO.caption + 1) })).data.error).toBe('too_long');
    expect((await p.send({ caption: 'see ubcsim.ca/free' })).data.error).toBe('no_links');
    const r = await p.send({ caption: 'what a shit\u200b day' });
    expect(r.status).toBe(201);
    expect(r.data.photo.caption).not.toMatch(/shit/);
  });

  it('refuse a slur or harassment without an offence, and record one only for a disguised slur', async () => {
    const p = await player('Slurry');
    const offences = () => env.DB.prepare('SELECT COUNT(*) AS n FROM offences WHERE account_id = ?').bind(p.id).first('n');
    expect((await p.send({ caption: 'nigger' })).data.error).toBe('caption_blocked');
    expect((await p.send({ caption: 'kill yourself' })).data.error).toBe('caption_blocked');
    expect(await offences()).toBe(0);
    expect((await p.send({ caption: 'n1gg3r' })).data.error).toBe('caption_blocked');
    expect(await offences()).toBe(1);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM newsletter_photos WHERE account_id = ?').bind(p.id).first('n')).toBe(0);
  });
});

describe('withdrawing', () => {
  it('withdraws a pending photo at once and clears its image', async () => {
    const p = await player('Shy');
    const id = (await p.send()).data.photo.id;
    expect((await p.withdraw(id)).data).toMatchObject({ state: 'withdrawn' });
    expect(await row(id)).toMatchObject({ state: 'withdrawn', image: null });
    expect((await p.withdraw(id)).status).toBe(409);
    const other = await player('NotMine');
    await later(p);
    const id2 = (await p.send()).data.photo.id;
    expect((await other.withdraw(id2)).status).toBe(404);
  });

  it('after a pick, flags it for staff and tells #ops; unpicking then withdraws it', async () => {
    hooked();
    const p = await player('Regret'), admin = await player('Andrew', { role: 'admin' });
    const id = (await p.send()).data.photo.id;
    expect((await admin.act({ action: 'pick', id })).data).toMatchObject({ state: 'picked' });
    sent.ops.length = 0;
    expect((await p.withdraw(id)).data).toMatchObject({ state: 'picked', unpick: true });
    expect(await row(id)).toMatchObject({ state: 'picked', unpick: 1 });
    expect(sent.ops).toHaveLength(1);
    expect(sent.ops[0].content).toMatch(/Unpick asked/);
    expect(sent.ops[0].embeds[0].url).toBe(ORIGIN + '/mod/photos/' + id);
    await p.withdraw(id);
    expect(sent.ops).toHaveLength(1);
    expect((await admin.act({ action: 'unpick', id })).data).toMatchObject({ state: 'withdrawn' });
    expect(await row(id)).toMatchObject({ state: 'withdrawn', unpick: 0, image: null });
  });
});

describe('staff gallery', () => {
  it('lets admins pick and unpick, helpers and mods reject, and refuses players', async () => {
    const p = await player('Subject'), helper = await player('Helper', { role: 'helper' }), mod = await player('Mod', { role: 'mod' }), admin = await player('Admin', { role: 'admin' }), nobody = await player('Nobody');
    const id = (await p.send()).data.photo.id;
    for (const who of [helper, mod]) expect((await who.act({ action: 'pick', id })).status).toBe(403);
    expect((await nobody.act({ action: 'pick', id })).status).toBe(403);
    expect((await nobody.act({ action: 'reject', id, why: 'quality' })).status).toBe(403);
    expect((await nobody.gallery()).status).toBe(403);
    expect((await helper.gallery()).data).toMatchObject({ pick: false, cap: NEWSPHOTO.picks });
    expect((await admin.gallery()).data).toMatchObject({ pick: true });
    expect((await admin.act({ action: 'pick', id })).data.state).toBe('picked');
    expect((await admin.act({ action: 'unpick', id })).data.state).toBe('pending');
    expect((await helper.act({ action: 'reject', id, why: 'other' })).data.error).toBe('note');
    expect((await helper.act({ action: 'reject', id, why: 'nope' })).data.error).toBe('bad_reason');
    expect((await helper.act({ action: 'reject', id, why: 'offtopic' })).data.state).toBe('rejected');
    expect(await row(id)).toMatchObject({ state: 'rejected', why: 'offtopic', reviewer: helper.id });
    expect((await admin.act({ action: 'pick', id })).status).toBe(409);
    const audit = await env.DB.prepare("SELECT action, actor FROM staff_actions WHERE target = ? AND action LIKE 'photo_%' ORDER BY id").bind(p.id).all();
    expect(audit.results).toEqual([{ action: 'photo_pick', actor: admin.id }, { action: 'photo_unpick', actor: admin.id }, { action: 'photo_reject', actor: helper.id }]);
  });

  it('removes an inappropriate photo with an image offence, and lists the week and the picks', async () => {
    const p = await player('Lewd'), q = await player('Nice'), mod = await player('Mod2', { role: 'mod' }), admin = await player('Curator2', { role: 'admin' });
    const bad = (await p.send()).data.photo.id, good = (await q.send({ caption: 'Rose Garden' })).data.photo.id;
    expect((await mod.act({ action: 'reject', id: bad, why: 'inappropriate' })).data.state).toBe('removed');
    expect(await row(bad)).toMatchObject({ state: 'removed', image: null });
    expect(await env.DB.prepare("SELECT kind, by_id FROM offences WHERE account_id = ?").bind(p.id).first()).toEqual({ kind: 'image', by_id: mod.id });
    await admin.act({ action: 'pick', id: good });
    const week = (await mod.gallery()).data;
    expect(week.photos.map((x) => x.id)).toEqual(expect.arrayContaining([bad, good]));
    expect(week.photos.find((x) => x.id === good)).toMatchObject({ name: 'Nice', code: q.code, caption: 'Rose Garden', state: 'picked', image: true, by: { name: 'Curator2' } });
    expect(week.photos.find((x) => x.id === good).account_id).toBeUndefined();
    const picked = (await mod.gallery('?tab=picked')).data;
    expect(picked.photos.map((x) => x.id)).toContain(good);
    expect(picked.photos.every((x) => x.state === 'picked')).toBe(true);
    expect((await mod.gallery('?id=' + good)).data.photo.id).toBe(good);
    const img = await mod.call('GET', '/api/admin/photos/image?id=' + good);
    expect(img.status).toBe(200);
  });

  it('refuses a staff member acting on their own or a linked account photo', async () => {
    const admin = await player('SelfAdmin', { role: 'admin' }), alt = await player('AdminAlt');
    await env.DB.prepare("UPDATE sessions SET device = 'dev-admin-alt' WHERE account_id IN (?, ?)").bind(admin.id, alt.id).run();
    const own = (await admin.send()).data.photo.id, theirs = (await alt.send()).data.photo.id;
    expect((await admin.act({ action: 'reject', id: own, why: 'quality' })).data.error).toBe('self');
    expect((await admin.act({ action: 'pick', id: theirs })).data.error).toBe('linked');
    expect((await admin.act({ action: 'pick', id: own })).data.state).toBe('picked');
    expect((await admin.act({ action: 'unpick', id: own })).data.error).toBe('self');
  });

  it('only lets an admin explicitly pick an existing submission of their own for publication', async () => {
    const p = await player('Editor');
    const { id, week } = (await p.send({ caption: 'Sunset' })).data.photo;
    for (const role of [null, 'helper', 'mod']) {
      await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, p.id).run();
      expect((await p.act({ action: 'pick', id })).status).toBe(403);
    }
    await env.DB.prepare("UPDATE accounts SET role = 'admin' WHERE id = ?").bind(p.id).run();
    expect((await p.gallery('?id=' + id)).data).toMatchObject({ pick: true, photo: { id, state: 'pending' } });
    expect((await p.act({ action: 'pick', id })).data.state).toBe('picked');
    expect((await p.act({ action: 'pick', id })).data.error).toBe('not_open');
    expect(await env.DB.prepare("SELECT actor, target FROM staff_actions WHERE action = 'photo_pick' AND json_extract(detail, '$.photo') = ?").bind(id).first()).toEqual({ actor: p.id, target: p.id });
    const reader = await player('Reader');
    await env.DB.prepare("INSERT INTO saves (account_id, version, data, updated_at, worth, worth_peak) VALUES (?, 1, '{}', 1, 5000, 5000), (?, 1, '{}', 1, 1000, 1000)").bind(p.id, reader.id).run();
    const pub = await p.call('POST', '/api/admin/newsletter', { body: { act: 'publish', week }, headers: KEY });
    expect(pub.status).toBe(200);
    const { sections } = (await reader.call('GET', '/api/newsletter?n=' + pub.data.issue.n)).data.issue;
    expect(sections.find((s) => s.id === 'photos').rows).toContainEqual({ id, name: 'Editor', caption: 'Sunset' });
    for (const board of ['rich', 'peak']) expect(sections.find((s) => s.id === board).rows.map((r) => r.name)).toEqual(['Reader']);
  });

  it('caps picks at NEWSPHOTO.picks a week', async () => {
    const week = weekKey(weekStart(Date.now()));
    const have = await env.DB.prepare("SELECT COUNT(*) AS n FROM newsletter_photos WHERE week = ? AND state = 'picked'").bind(week).first('n');
    const filler = await player('Filler');
    for (let i = have; i < NEWSPHOTO.picks; i++) {
      await env.DB.prepare("INSERT INTO newsletter_photos (id, account_id, week, state, mime, w, h, created_at, picked_at) VALUES (?, ?, ?, 'picked', 'image/jpeg', 1, 1, ?, ?)")
        .bind('f' + String(i).padStart(15, '0'), filler.id, week, Date.now(), Date.now()).run();
    }
    const p = await player('Late'), admin = await player('Curator3', { role: 'admin' });
    const id = (await p.send()).data.photo.id;
    expect((await admin.act({ action: 'pick', id })).data.error).toBe('cap');
    expect((await admin.act({ action: 'pick', id: (await admin.send()).data.photo.id })).data.error).toBe('cap');
    await env.DB.prepare("DELETE FROM newsletter_photos WHERE account_id = ?").bind(filler.id).run();
  });

  it('changes nothing on GET', async () => {
    const p = await player('Getter'), admin = await player('Curator4', { role: 'admin' });
    const id = (await p.send()).data.photo.id;
    for (const path of ['/api/admin/photos?action=pick&id=' + id, '/api/admin/photos?id=' + id + '&action=reject&why=quality', '/api/photos/withdraw?id=' + id]) await admin.call('GET', path);
    await p.call('GET', '/api/photos/withdraw?id=' + id);
    expect(await row(id)).toMatchObject({ state: 'pending', unpick: 0, reviewer: null });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM staff_actions WHERE target = ?").bind(p.id).first('n')).toBe(0);
  });

  it('serves the gallery page with no framing, indexing or caching, from the #ops link path', async () => {
    const res = await (await import('../index.js')).default.fetch(new Request(ORIGIN + '/mod/photos/0123456789abcdef'), { ...env, ASSETS: { fetch: async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }) } });
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });
});

describe('Discord', () => {
  it('posts each new photo to #ops as a needs-action line with the image, player, caption and gallery link', async () => {
    hooked();
    const p = await player('Poster');
    const id = (await p.send({ caption: 'Koerner at dusk' })).data.photo.id;
    expect(sent.ops).toHaveLength(1);
    const [b] = sent.ops;
    expect(b.content).toBe('⚠ **Photo for the newsletter** Poster (' + p.code + ')');
    expect(b.allowed_mentions).toEqual({ parse: [] });
    expect(b.embeds[0]).toMatchObject({ color: 0xf0a020, title: 'Open in the gallery', url: ORIGIN + '/mod/photos/' + id, image: { url: ORIGIN + '/api/photos/' + id }, description: '"Koerner at dusk"' });
  });

  it('sends picks and rejects to the logs channel as staff actions', async () => {
    hooked();
    const p = await player('Logged'), admin = await player('Curator5', { role: 'admin' }), helper = await player('Sorter5', { role: 'helper' });
    const a = (await p.send()).data.photo.id;
    await later(p);
    const b = (await p.send()).data.photo.id;
    await admin.act({ action: 'pick', id: a });
    await helper.act({ action: 'reject', id: b, why: 'other', note: 'blurry' });
    const lines = sent.logs.map((x) => x.content);
    expect(lines).toContain('🛡 **Newsletter photo picked** Logged (' + p.code + ')');
    expect(lines).toContain('🛡 **Newsletter photo rejected** Logged (' + p.code + ')');
    expect(sent.logs.find((x) => /rejected/.test(x.content)).embeds[0].description).toMatch(/Other · "blurry" · by Sorter5/);
  });
});

describe('published photos', () => {
  it('serve their image while pending or picked, and get the report flow once picked', async () => {
    hooked();
    const p = await player('Pub'), admin = await player('Curator6', { role: 'admin' }), reader = await player('Reader');
    const id = (await p.send()).data.photo.id;
    expect((await reader.call('GET', '/api/photos/' + id)).status).toBe(200);
    expect((await reader.call('POST', '/api/photos/' + id + '/report', { body: { reason: 'sexual' } })).status).toBe(404);
    await admin.act({ action: 'pick', id });
    sent.ops.length = 0;
    expect((await p.call('POST', '/api/photos/' + id + '/report', { body: { reason: 'sexual' } })).data.error).toBe('self');
    expect((await reader.call('POST', '/api/photos/' + id + '/report', { body: { reason: 'nope' } })).data.error).toBe('bad_reason');
    expect((await reader.call('POST', '/api/photos/' + id + '/report', { body: { reason: 'sexual' } })).status).toBe(201);
    expect((await reader.call('POST', '/api/photos/' + id + '/report', { body: { reason: 'sexual' } })).data.again).toBe(true);
    expect(sent.ops).toHaveLength(1);
    expect(sent.ops[0].content).toMatch(/Newsletter photo reported/);
    expect(sent.ops[0].embeds[0].url).toBe(ORIGIN + '/mod/photos/' + id);
    expect((await admin.gallery('?id=' + id)).data.photo.reports).toBe(1);
    await admin.act({ action: 'unpick', id });
    await admin.act({ action: 'reject', id, why: 'quality' });
    expect((await reader.call('GET', '/api/photos/' + id)).status).toBe(404);
  });

  it('are in the week\'s newsletter, credited by name, in pick order', async () => {
    const a = await player('Ansel'), b = await player('Dorothea'), admin = await player('Curator7', { role: 'admin' });
    const first = (await b.send({ caption: 'Main Mall' })).data.photo.id, second = (await a.send()).data.photo.id;
    await admin.act({ action: 'pick', id: first });
    await admin.act({ action: 'pick', id: second });
    const snap = await snapshot(env, weekStart(Date.now()), 'issue');
    const photos = snap.sections.find((s) => s.id === 'photos');
    const mine = photos.rows.filter((r) => r.id === first || r.id === second);
    expect(mine).toEqual([{ id: first, name: 'Dorothea', caption: 'Main Mall' }, { id: second, name: 'Ansel' }]);
  });
});
