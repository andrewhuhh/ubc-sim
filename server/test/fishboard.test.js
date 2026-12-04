import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { recordFish } from '../fishboard.js';
import { catchOf, parOf, lengthOf, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { DAY_MS } from '../../src/core/gametime.js';

const signedIn = async (name) => {
  const c = client();
  const { data } = await c.call('POST', '/api/session');
  if (name) expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  return { c, id: data.account.id };
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'dev1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const records = async (c, zone) => (await c.call('GET', '/api/fish/records?zone=' + zone)).data;
const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });

describe('fishing spot records', () => {
  afterEach(() => vi.useRealTimers());

  it('puts a landed catch on its spot\'s records under the angler\'s name', async () => {
    const { c } = await signedIn('Reel Deal');
    expect(await records(c, 'garden')).toEqual({ zone: 'garden', big: null, small: null, rare: null });
    const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS;
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'garden', d: 4 }])).data.results[0].line;
    at(T0 + line.b.at);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].ok).toBe(true);
    at(T0 + line.b.at + parOf(catchOf(line.id, line.kg)) * 1000 + 20);
    const land = (await send(c, [{ t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0 } }])).data.results[0];
    expect(land.ok).toBe(true);
    vi.useRealTimers();
    const r = await records(c, 'garden');
    if (BY_ID[line.id].kind === 'junk' || BY_ID[line.id].kind === 'treasure') return expect(r.big).toBe(null);
    const want = { name: 'Reel Deal', id: line.id, kg: line.kg, cm: lengthOf(BY_ID[line.id], line.kg), shiny: !!line.shiny, me: true };
    for (const k of ['big', 'small', 'rare']) expect(r[k]).toMatchObject(want);
  });

  it('keeps the largest, smallest and rarest catch, never junk, and the first of a tie', async () => {
    const a = await signedIn('Ada'), b = await signedIn('Bo');
    await recordFish(env, a.id, [{ id: 'perch', kg: 0.2, zone: 'acadia' }, { id: 'textbook', kg: 0.01, zone: 'acadia' }], 1);
    await recordFish(env, b.id, [{ id: 'chinook', kg: 12, zone: 'acadia' }, { id: 'perch', kg: 0.2, zone: 'acadia', shiny: true }], 2);
    await recordFish(env, b.id, [{ id: 'perch', kg: 0.2, zone: 'acadia' }, { id: 'nope', kg: 1, zone: 'acadia' }, { id: 'perch', kg: 0.1, zone: 'atlantis' }], 3);
    const r = await records(a.c, 'acadia');
    expect(r.big).toMatchObject({ name: 'Bo', id: 'chinook', kg: 12, me: false });
    expect(r.small).toMatchObject({ name: 'Ada', id: 'perch', kg: 0.2, me: true, at: 1 });
    expect(r.rare).toMatchObject({ name: 'Bo', id: 'chinook', shiny: false });
    expect((await records(a.c, 'tower')).big).toBe(null);
    expect((await a.c.call('GET', '/api/fish/records?zone=atlantis')).status).toBe(400);
  });

  it('ranks a shiny above a plain catch of its tier and below the next tier', async () => {
    const a = await signedIn('Cy');
    await recordFish(env, a.id, [{ id: 'herring', kg: 0.2, zone: 'spanish' }], 1);
    await recordFish(env, a.id, [{ id: 'perch', kg: 0.2, zone: 'spanish', shiny: true }], 2);
    expect((await records(a.c, 'spanish')).rare).toMatchObject({ id: 'perch', shiny: true });
    await recordFish(env, a.id, [{ id: 'flounder', kg: 1, zone: 'spanish' }], 3);
    expect((await records(a.c, 'spanish')).rare).toMatchObject({ id: 'flounder' });
  });
});
