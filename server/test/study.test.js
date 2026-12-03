import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { STUDY } from '../../src/net/protocol.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { THEMES } from '../../src/player/boxdata.js';
import { rewardBoxes, REWARD } from '../../src/activities/study/studydata.js';
import { BAG_MAX } from '../../src/economy/actions.js';
import { stored, economyOf, putEconomy, writeSave } from '../save.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';

const MIN = 60000;
const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  c.id = r.data.account.id;
  return c;
};
const study = (c, action, mins) => c.call('POST', '/api/study', { body: { action, mins } });
/** Moves the running session back in time: it started `ago` ms ago and the last heartbeat came `beat` ms ago. */
const age = (c, ago, beat) => env.DB.prepare('UPDATE study SET started_at = ?, beat_at = ? WHERE account_id = ?').bind(Date.now() - ago, Date.now() - beat, c.id).run();
const bag = async (c) => (await c.call('GET', '/api/save')).data.data?.sections.backpack?.keys.backpack.items ?? [];
/** Runs a 25-minute session to its end with heartbeats kept, and finishes it. */
/** Fills the backpack with sold-out cloth boxes until `free` slots are left. */
const fill = async (c, free) => {
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = row ? stored(row) : { v: 2, sections: {} };
  const s = economyOf(data), bag = s.backpack;
  while (bag.items.length < BAG_MAX - free) bag.items.push({ k: 'box', id: THEMES[0].id + '-cloth', u: bag.next++, at: 0 });
  putEconomy(data, s);
  expect(await writeSave(env, c.id, row?.version ?? 0, data, Date.now())).toBeTruthy();
};
const session = async (c) => {
  expect((await study(c, 'start', 25)).status).toBe(200);
  await age(c, 25 * MIN + 1000, 30000);
  return study(c, 'finish');
};

describe('study sessions on /api/study', () => {
  it('starts one session per account at an offered length', async () => {
    const c = await signedIn();
    expect((await study(c, 'start', 30)).data.error).toBe('bad_length');
    const r = await study(c, 'start', 50);
    expect(r.data.session.end - r.data.session.start).toBe(50 * MIN);
    expect(r.data.left).toBe(STUDY.cap);
    const again = await study(c, 'start', 25);
    expect(again.status).toBe(409);
    expect(again.data.error).toBe('active');
    expect((await c.call('GET', '/api/study')).data.session).toMatchObject({ start: r.data.session.start, missed: false });
  });

  it('refuses an early finish and keeps the session running', async () => {
    const c = await signedIn();
    await study(c, 'start', 25);
    await age(c, 24 * MIN, 20000);
    const r = await study(c, 'finish');
    expect(r.status).toBe(409);
    expect(r.data.error).toBe('too_early');
    expect((await c.call('GET', '/api/study')).data.session).not.toBeNull();
    expect(await bag(c)).toEqual([]);
  });

  it('grants two Styleboxes once a 25-minute session has run with heartbeats kept', async () => {
    const c = await signedIn();
    await study(c, 'start', 25);
    await age(c, 20 * MIN, 50000);
    expect((await study(c, 'beat')).data.session.missed).toBe(false);
    await age(c, 25 * MIN, 40000);
    const r = await study(c, 'finish');
    expect(r.status).toBe(200);
    expect(r.data.why).toBeNull();
    expect(r.data.reward.boxes.map((id) => BOX[id].tier)).toEqual(['style', 'style']);
    expect(r.data.session).toBeNull();
    expect(r.data.left).toBe(STUDY.cap - 1);
    expect(await bag(c)).toEqual(r.data.reward.items);
    expect(r.data.reward.items.map((it) => it.id)).toEqual(r.data.reward.boxes);
    expect(r.data.reward.items.every((it) => it.k === 'box')).toBe(true);
    expect((await study(c, 'finish')).data.error).toBe('none');
  });

  it('grants a Reserve Stylebox and a Stylebox for a 50-minute session', async () => {
    const c = await signedIn();
    await study(c, 'start', 50);
    await age(c, 50 * MIN + 1000, 30000);
    const r = await study(c, 'finish');
    expect(r.data.why).toBeNull();
    expect(r.data.reward.boxes.map((id) => BOX[id].tier)).toEqual(['reserve', 'style']);
    expect(await bag(c)).toEqual(r.data.reward.items);
    expect(r.data.left).toBe(STUDY.cap - 1);
  });

  it('grants nothing and keeps the day\'s count when both boxes don\'t fit', async () => {
    const c = await signedIn();
    await fill(c, 1);
    const r = await session(c);
    expect(r.data).toMatchObject({ reward: null, why: 'full', left: STUDY.cap });
    expect((await bag(c)).length).toBe(BAG_MAX - 1);
  });

  it('forfeits the reward after a heartbeat gap but does not end the session early', async () => {
    const c = await signedIn();
    await study(c, 'start', 25);
    await age(c, 10 * MIN, STUDY.gap + MIN);
    const beat = await study(c, 'beat');
    expect(beat.data.session.missed).toBe(true);
    expect((await study(c, 'finish')).data.error).toBe('too_early');
    expect((await study(c, 'start', 25)).data.error).toBe('active');
    await env.DB.prepare('UPDATE study SET started_at = ?, beat_at = ? WHERE account_id = ?').bind(Date.now() - 25 * MIN - 1000, Date.now() - 1000, c.id).run();
    const r = await study(c, 'finish');
    expect(r.data).toMatchObject({ reward: null, why: 'missed', left: STUDY.cap });
    expect(await bag(c)).toEqual([]);
  });

  it('counts a gap that runs into the end of the session', async () => {
    const c = await signedIn();
    await study(c, 'start', 25);
    await age(c, 30 * MIN, 30 * MIN - 21 * MIN);
    expect((await study(c, 'finish')).data.why).toBe('missed');
  });

  it('rewards at most the daily cap of sessions, and later ones still run', async () => {
    const c = await signedIn();
    for (let i = 0; i < STUDY.cap; i++) expect((await session(c)).data.reward).not.toBeNull();
    const over = await session(c);
    expect(over.status).toBe(200);
    expect(over.data).toMatchObject({ reward: null, why: 'cap', left: 0 });
    expect((await study(c, 'start', 25)).data).toMatchObject({ left: 0, session: { missed: false } });
    expect((await bag(c)).length).toBe(STUDY.cap * 2);
  });

  it('pays a fixed set of boxes per length, in every theme', () => {
    const rand = seeded(87), themes = new Set();
    for (let i = 0; i < 2000; i++) {
      for (const mins of STUDY.mins) {
        const boxes = rewardBoxes(mins, rand).map((id) => BOX[id]);
        expect(boxes.map((b) => b.tier)).toEqual(REWARD[mins]);
        boxes.forEach((b) => themes.add(b.theme));
      }
    }
    expect(Object.keys(REWARD).map(Number)).toEqual(STUDY.mins);
    expect(themes.size).toBe(THEMES.length);
  });
});
