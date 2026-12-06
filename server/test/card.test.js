import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { SECTIONS, SECTION_OF } from '../../src/net/protocol.js';
import { CARD } from '../../src/player/carddata.js';
import { course } from '../../src/activities/races/racerules.js';
import { clearBio } from '../card.js';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

/** Stores a save holding these economy keys (closet, backpack). */
function hold(id, keys) {
  const sections = {};
  for (const [k, v] of Object.entries(keys)) (sections[SECTION_OF[k]] ||= { v: SECTIONS[SECTION_OF[k]].v, keys: {} }).keys[k] = v;
  return env.DB.prepare('INSERT OR REPLACE INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, 1)').bind(id, JSON.stringify({ v: 2, sections })).run();
}

const put = (c, body) => c.call('PUT', '/api/profile', { body });
const card = async (viewer, of) => (await viewer.call('GET', '/api/player?code=' + of.code)).data;
const PIECE = { u: 'abcd1234', id: 'curio.l.dapper', w: 0.1, s: 1, at: 1 };
const bag = (items) => ({ v: 1, next: 10, items, auto: [] });

describe('profile bio', () => {
  it('stores a bio that others see, masks swear words and clears with an empty string', async () => {
    const [a, b] = [await player(), await player()];
    let r = await put(a, { bio: '  Fishing  at Wreck Beach, go Birds! ' });
    expect(r.status).toBe(200);
    expect(r.data.card.bio).toBe('Fishing at Wreck Beach, go Birds!');
    expect((await card(b, a)).bio).toBe('Fishing at Wreck Beach, go Birds!');
    r = await put(a, { bio: 'this exam is shit' });
    expect(r.data.card.bio).toBe('this exam is s***');
    r = await put(a, { bio: '' });
    expect(r.data.card.bio).toBe(null);
  });

  it('refuses a bio that is too long, carries a link or a slur (an offence), and stores nothing', async () => {
    const [a, b] = [await player(), await player()];
    expect((await put(a, { bio: 'x'.repeat(CARD.bioMax + 1) })).data.error).toBe('bad_bio');
    expect((await put(a, { bio: 'x'.repeat(CARD.bioMax) })).status).toBe(200);
    for (const bad of ['add me at discord.gg/abc', 'you f4ggot']) {
      const r = await put(a, { bio: bad });
      expect(r.status, bad).toBe(400);
      expect(r.data.error, bad).toBe('bio_blocked');
    }
    expect((await card(b, a)).bio).toBe('x'.repeat(CARD.bioMax));
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'chat_evasion'").bind(a.id).first('n');
    expect(n).toBe(1);
  });

  it('allows CARD.bioEdits changes per window, counts the same bio again as no change, then opens again', async () => {
    const a = await player();
    for (let i = 0; i < CARD.bioEdits; i++) expect((await put(a, { bio: 'bio ' + i })).status).toBe(200);
    expect((await put(a, { bio: 'bio ' + (CARD.bioEdits - 1) })).status).toBe(200);
    const r = await put(a, { bio: 'one more' });
    expect(r.status).toBe(429);
    expect(r.data.error).toBe('bio_cooldown');
    expect(r.data.retryAt).toBeGreaterThan(Date.now());
    expect((await put(a, { tint: '0055b7' })).status).toBe(200);
    await env.DB.prepare('UPDATE accounts SET bio_at = bio_at - ? WHERE id = ?').bind(CARD.bioWindow, a.id).run();
    expect((await put(a, { bio: 'one more' })).status).toBe(200);
  });

  it('clearBio wipes a bio for moderation', async () => {
    const [a, b] = [await player(), await player()];
    await put(a, { bio: 'hello' });
    await clearBio(env, a.id);
    expect((await card(b, a)).bio).toBe(null);
  });
});

describe('profile tint', () => {
  it('takes a free Look swatch, refuses an unknown one and locks a theme tint until the closet holds a piece of it', async () => {
    const [a, b] = [await player(), await player()];
    expect((await put(a, { tint: 'nope' })).data.error).toBe('bad_tint');
    let r = await put(a, { tint: 'curio' });
    expect(r.status).toBe(403);
    expect(r.data.error).toBe('locked');
    await hold(a.id, { closet: { v: 2, pieces: [{ u: 'tttt1111', id: 'tidewater.windbreaker.solid.kelp', w: 0.2, s: 1, at: 1 }] } });
    expect((await put(a, { tint: 'curio' })).data.error).toBe('locked');
    await hold(a.id, { closet: { v: 2, pieces: [PIECE] } });
    r = await put(a, { tint: 'curio' });
    expect(r.status).toBe(200);
    expect(r.data.card.tint).toBe('curio');
    expect((await card(b, a)).tint).toBe('curio');
    await hold(a.id, { closet: { v: 2, pieces: [] } });
    expect((await card(b, a)).tint).toBe(null);
    expect((await put(a, { tint: null })).data.card.tint).toBe(null);
  });
});

describe('profile showcase', () => {
  it('pins a closet piece only while the closet holds it', async () => {
    const [a, b] = [await player(), await player()];
    expect((await put(a, { showcase: { k: 'piece', u: PIECE.u } })).data.error).toBe('not_owned');
    expect((await put(a, { showcase: { k: 'piece', u: 'NOT VALID' } })).data.error).toBe('bad_showcase');
    await hold(a.id, { closet: { v: 2, pieces: [PIECE] } });
    expect((await put(a, { showcase: { k: 'piece', u: PIECE.u } })).status).toBe(200);
    expect((await card(b, a)).showcase).toMatchObject({ k: 'piece', id: PIECE.id, w: PIECE.w });
    await hold(a.id, { closet: { v: 2, pieces: [] } });
    expect((await card(b, a)).showcase).toBe(null);
  });

  it('pins a rare or shiny catch from the backpack, never a common one', async () => {
    const a = await player();
    await hold(a.id, { backpack: bag([{ u: 1, k: 'catch', id: 'herring', kg: 0.2 }, { u: 2, k: 'catch', id: 'lingcod', kg: 5 }]) });
    let r = await put(a, { showcase: { k: 'catch', u: 1 } });
    expect(r.status).toBe(403);
    expect(r.data.error).toBe('not_owned');
    r = await put(a, { showcase: { k: 'catch', u: 2 } });
    expect(r.status).toBe(200);
    expect(r.data.card.showcase).toMatchObject({ k: 'catch', id: 'lingcod' });
    expect((await put(a, { showcase: { k: 'catch', u: 3 } })).data.error).toBe('not_owned');
  });

  it('pins a race best or spot record the account holds', async () => {
    const [a, b] = [await player(), await player()];
    expect((await put(a, { showcase: { k: 'race', id: 'stairs' } })).data.error).toBe('not_owned');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, ?, ?, ?, ?, ?)').bind('stairs', course('stairs').version, a.id, 'A', 401234, 1),
      env.DB.prepare('INSERT INTO fish_records (zone, kind, account_id, item, kg, shiny, score, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('spanish', 'big', a.id, 'sculpin', 1.42, 0, 1.42, 1),
    ]);
    expect((await put(a, { showcase: { k: 'race', id: 'stairs' } })).status).toBe(200);
    expect((await card(b, a)).showcase).toEqual({ k: 'race', id: 'stairs', ms: 401234 });
    expect((await put(a, { showcase: { k: 'spot', zone: 'spanish', kind: 'small' } })).data.error).toBe('not_owned');
    expect((await put(a, { showcase: { k: 'spot', zone: 'spanish', kind: 'big' } })).status).toBe(200);
    expect((await card(b, a)).showcase).toMatchObject({ k: 'spot', zone: 'spanish', kind: 'big', item: 'sculpin' });
    expect((await put(a, { showcase: null })).data.card.showcase).toBe(null);
  });

  it('checks every field before writing any', async () => {
    const a = await player();
    const r = await put(a, { bio: 'kept out', showcase: { k: 'race', id: 'stairs' } });
    expect(r.data.error).toBe('not_owned');
    expect((await card(a, a)).bio).toBe(null);
  });
});
