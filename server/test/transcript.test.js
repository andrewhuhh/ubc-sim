import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { BY_ID as FISH, recordable } from '../../src/activities/fishing/fishloot.js';
import { COURSES as RACES } from '../../src/activities/races/coursedata.js';
import { COURSES, BY_ID, GRAD, YEARS, creditOf, creditsOf, yearOf, standingLabel } from '../../src/activities/transcript/transcriptdata.js';
import { NEWS, FUNNEL } from '../../src/net/protocol.js';
import { fresh } from '../../src/economy/actions.js';
import { bump, countRound } from '../stats.js';
import { grant } from '../econ.js';
import { putEconomy } from '../save.js';
import { factsOf } from '../transcript.js';
import { standing, revealedOf, markPlay, STANDING } from '../standing.js';
import { snapshot } from '../tops.js';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  return c;
}
const fishOf = (tier) => Object.values(FISH).find((it) => recordable(it) && it.tier === tier);
async function saveWith(id, edit) {
  const s = fresh();
  edit(s);
  const data = { v: 2, sections: {} };
  putEconomy(data, s);
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT (account_id) DO UPDATE SET data = excluded.data, version = version + 1')
    .bind(id, JSON.stringify(data), Date.now()).run();
}

describe('transcript registry', () => {
  it('has unique ids and codes, known facts, and room to graduate without casino or friends', async () => {
    expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
    expect(new Set(COURSES.map((c) => c.code)).size).toBe(COURSES.length);
    const facts = await factsOf(env, (await player()).id);
    for (const c of COURSES) expect(Object.keys(facts), c.id).toContain(c.fact);
    expect(creditsOf(COURSES.map((c) => c.id))).toBeGreaterThan(GRAD);
    expect(creditsOf(COURSES.filter((c) => !/^(econ|arts)/.test(c.id)).map((c) => c.id))).toBeGreaterThan(GRAD - 12);
  });

  it('asks for every race course and every casino game that exists', () => {
    expect(BY_ID.kin330.need).toBe(RACES.length);
    expect(BY_ID.econ210.need).toBe(Object.keys(NEWS.games).filter((g) => g !== 'flip').length);
  });

  it('gives UBC year standing at 24, 48 and 72 credits', () => {
    expect(YEARS.map(yearOf)).toEqual([1, 2, 3, 4]);
    expect([yearOf(23), yearOf(47), yearOf(500)]).toEqual([1, 2, 4]);
  });
});

describe('transcript facts', () => {
  it('reads catches by tier, spots, rods, races, casino rounds (not coin flips), friends, routes and a held room', async () => {
    const a = await player(), b = await player();
    const common = fishOf(0), rare = fishOf(2), legend = fishOf(4);
    await saveWith(a.id, (s) => {
      s.fishbook.species[common.id] = { n: 7 };
      s.fishbook.species[rare.id] = { n: 2 };
      s.fishbook.species[legend.id] = { n: 1 };
      s.home.unit = 'totem';
    });
    await bump(env, a.id, { 'zone:tower': 3, 'zone:spanish': 1, 'zone:acadia': 0, 'rod:starter': 4, race: 4, 'race:vs': 2, 'race:win': 1, bus: 2 });
    await countRound(env, a.id, 'Blackjack', -100);
    await countRound(env, a.id, 'Blackjack', 100);
    await countRound(env, a.id, 'Roulette', 50);
    await bump(env, a.id, { 'cas:flip:n': 9 });
    const now = Date.now();
    await env.DB.prepare('INSERT INTO friends (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind(a.id, b.id, now).run();
    await env.DB.batch([RACES[0].id, RACES[1].id].map((r) => env.DB.prepare("INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, 'v', ?, 'A', 1000, ?)").bind(r, a.id, now)));
    const f = await factsOf(env, a.id);
    expect(f).toMatchObject({ fish: 10, species: 3, rare: 3, epic: 1, legendary: 1, spots: 2, rods: 1, race: 4, 'race:vs': 2, 'race:win': 1, bus: 2, rounds: 3, games: 2, friends: 1, routes: 2, home: 1, del: 0 });
  });
});

describe('GET /api/transcript', () => {
  it('credits each passed course once, keeps it, and shows progress on the rest', async () => {
    const a = await player();
    expect((await a.call('GET', '/api/transcript')).data).toMatchObject({ credits: 0, year: 1, alumAt: null, done: [], fresh: [] });
    await bump(env, a.id, { race: 10, 'race:win': 1 });
    const first = (await a.call('GET', '/api/transcript')).data;
    expect(first.fresh.sort()).toEqual(['kin110', 'kin115', 'kin120']);
    expect(first.credits).toBe(9);
    expect(first.have.kin250).toBe(10);
    expect(first.have.kin110).toBeUndefined();
    const again = (await a.call('GET', '/api/transcript')).data;
    expect(again.fresh).toEqual([]);
    expect(again.done).toEqual(first.done);
    await env.DB.prepare("UPDATE player_stats SET n = 0 WHERE account_id = ? AND stat = 'race'").bind(a.id).run();
    expect((await a.call('GET', '/api/transcript')).data.credits).toBe(9);
  });

  it('needs a session', async () => {
    expect((await client().call('GET', '/api/transcript')).status).toBe(401);
  });

  it('dates graduation by the course that reached it', () => {
    const done = COURSES.map((c, i) => [c.id, 1000 + i]);
    let n = 0, at = null;
    for (const [id, t] of done) if (at === null && (n += BY_ID[id].cr ?? 3) >= GRAD) at = t;
    expect(standing(done)).toMatchObject({ year: 4, alumAt: at });
    expect(standing([['retired', 1]])).toMatchObject({ credits: 0, year: 1, alumAt: null });
  });
});

describe('new counters', () => {
  it('counts every bus fare tapped, passes included', async () => {
    const a = await player();
    await grant(env, a.id, 'cairn', 2000);
    let n = 0;
    const send = (acts) => a.call('POST', '/api/econ', { body: { cid: 'bus', acts: acts.map((x) => ({ n: ++n, ...x })) } });
    await send([{ t: 'fare' }, { t: 'fare' }]);
    expect(await env.DB.prepare("SELECT n FROM player_stats WHERE account_id = ? AND stat = 'bus'").bind(a.id).first('n')).toBe(2);
  });
});

/** Credits every course but biol111 (old), up to one course short of graduating; landing 10 fish then graduates. */
async function nearGrad(id) {
  const put = env.DB.prepare('INSERT OR IGNORE INTO credits (account_id, course, at) VALUES (?, ?, ?)'), rows = [];
  let n = 0;
  for (const c of COURSES) {
    if (c.id === 'biol111' || n + creditOf(c) >= GRAD) continue;
    n += creditOf(c);
    rows.push(put.bind(id, c.id, 1000 + rows.length));
  }
  expect(n + creditOf(BY_ID.biol111)).toBeGreaterThanOrEqual(GRAD);
  await env.DB.batch(rows);
}
const reveal = (id) => env.DB.prepare('UPDATE accounts SET returned_at = 0 WHERE id = ?').bind(id).run();
const gradAt = (id) => env.DB.prepare('SELECT grad_at FROM accounts WHERE id = ?').bind(id).first('grad_at');

describe('graduation', () => {
  it('dates graduation once when the last course passes, and lists the grad in the week\'s newsletter', async () => {
    const a = await player(), b = await player();
    await reveal(a.id);
    await a.call('GET', '/api/transcript');
    await nearGrad(a.id);
    const before = Date.now();
    await saveWith(a.id, (s) => { s.fishbook.species[fishOf(0).id] = { n: 10 }; });
    const t = (await a.call('GET', '/api/transcript')).data;
    expect(t.fresh).toContain('biol111');
    expect(t.alumAt).toBeGreaterThanOrEqual(before);
    const at = await gradAt(a.id);
    expect(at).toBe(t.alumAt);
    await a.call('GET', '/api/transcript');
    expect(await gradAt(a.id)).toBe(at);
    const name = 'Grad ' + a.id.slice(0, 6), hidden = 'Hidden ' + b.id.slice(0, 6);
    await env.DB.prepare('UPDATE accounts SET created_at = 0, name = ? WHERE id = ?').bind(name, a.id).run();
    await env.DB.prepare('UPDATE accounts SET created_at = 0, name = ?, grad_at = ?, tops_hidden = 1 WHERE id = ?').bind(hidden, at, b.id).run();
    const rows = (await snapshot(env, at - 1000, 'live', at + 1000)).sections.find((x) => x.id === 'grads')?.rows || [];
    expect(rows).toContainEqual({ rank: 1, name });
    expect(rows.map((r) => r.name)).not.toContain(hidden);
  });

  it('keeps a graduation earned before the Transcript is revealed out of the news and the newsletter', async () => {
    const a = await player();
    await a.call('GET', '/api/transcript');
    await nearGrad(a.id);
    await saveWith(a.id, (s) => { s.fishbook.species[fishOf(0).id] = { n: 10 }; });
    const t = (await a.call('GET', '/api/transcript')).data;
    expect(t).toMatchObject({ revealed: false });
    expect(t.alumAt).not.toBeNull();
    expect(await gradAt(a.id)).toBe(0);
  });

  it('labels standings by year and by graduation year', () => {
    expect([1, 2, 3, 4].map((year) => standingLabel({ year }))).toEqual(['1st year', '2nd year', '3rd year', '4th year']);
    expect(standingLabel({ year: 4, alum: Date.UTC(2026, 5, 1) })).toBe("Alum '26");
  });
});

describe('transcript reveal', () => {
  it('stays hidden through a long first session, reloads and reconnects included, while credits are kept', async () => {
    const a = await player(), t0 = Date.now();
    await env.DB.prepare('UPDATE accounts SET created_at = 0 WHERE id = ?').bind(a.id).run();
    const ms = env.DB.prepare('INSERT INTO milestones (account_id, key, at, s) VALUES (?, ?, ?, ?)');
    await ms.bind(a.id, 'm30', 1, 1).run();
    await ms.bind(a.id, 'friend', 1, 0).run();
    await markPlay(env, [a.id], true, t0);
    for (let t = t0 + STANDING.beatMs; t <= t0 + 3 * 3600e3; t += STANDING.beatMs) await markPlay(env, [a.id], false, t);
    await markPlay(env, [a.id], true, t0 + 3 * 3600e3 + 60e3);
    await bump(env, a.id, { race: 10, 'race:win': 1 });
    const t = (await a.call('GET', '/api/transcript')).data;
    expect(t).toMatchObject({ revealed: false, credits: 9 });
    expect(await revealedOf(env, a.id)).toBe(false);
  });

  it('shows after the player comes back into play after a break, with the first session\'s credits', async () => {
    const a = await player(), t0 = Date.now() - 2 * 3600e3;
    await bump(env, a.id, { race: 10, 'race:win': 1 });
    await markPlay(env, [a.id], true, t0);
    expect((await a.call('GET', '/api/transcript')).data).toMatchObject({ revealed: false, credits: 9 });
    await markPlay(env, [a.id], false, t0 + 40 * 60e3);
    await markPlay(env, [a.id], true, t0 + 40 * 60e3 + STANDING.returnMs - 1000);
    expect(await revealedOf(env, a.id)).toBe(false);
    await markPlay(env, [a.id], true, t0 + 40 * 60e3 + 2 * STANDING.returnMs);
    const t = (await a.call('GET', '/api/transcript')).data;
    expect(t).toMatchObject({ revealed: true, credits: 9 });
    expect(t.done.map(([id]) => id).sort()).toEqual(['kin110', 'kin115', 'kin120']);
  });

  it('shows a revealed player\'s year on their card, and nothing before they have credits or are revealed', async () => {
    const a = await player(), b = await player();
    const code = (await a.call('GET', '/api/friends')).data.code;
    const card = async () => (await b.call('GET', '/api/player?code=' + code)).data;
    await bump(env, a.id, { race: 10, 'race:win': 1 });
    await a.call('GET', '/api/transcript');
    expect((await card()).standing).toBeUndefined();
    await reveal(a.id);
    expect((await card()).standing).toEqual({ year: 1 });
    await nearGrad(a.id);
    await saveWith(a.id, (s) => { s.fishbook.species[fishOf(0).id] = { n: 10 }; });
    await a.call('GET', '/api/transcript');
    expect((await card()).standing).toEqual({ year: 4, alum: expect.any(Number) });
  });
});
