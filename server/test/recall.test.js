import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { env } from 'cloudflare:test';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { RECALL } from '../../src/activities/residences/homedata.js';
import { HOME } from '../../src/economy/prices.js';

const leased = (now = 1000) => {
  const s = fresh();
  s.wallet.cents = 1e8;
  apply(s, { t: 'lease', unit: 'brock', weeks: 1 }, { now });
  return s;
};

describe('home key recall', () => {
  it('needs a live key in the backpack', () => {
    expect(apply(fresh(), { t: 'recall' }, { now: 1000 })).toMatchObject({ ok: false, err: 'locked' });
    const s = leased();
    expect(apply(s, { t: 'recall' }, { now: 2000 + HOME.week })).toMatchObject({ ok: false, err: 'locked' });
    s.backpack.items = s.backpack.items.filter((x) => x.k !== 'key');
    expect(apply(s, { t: 'recall' }, { now: 2000 })).toMatchObject({ ok: false, err: 'no_key' });
  });

  it('runs once per cooldown and keeps its stamp through a load', () => {
    const s = leased();
    expect(apply(s, { t: 'recall' }, { now: 5000 })).toEqual({ ok: true });
    expect(s.home.recall).toBe(5000);
    expect(apply(s, { t: 'recall' }, { now: 5000 + RECALL.cooldown - 1 })).toEqual({ ok: false, err: 'cooldown', wait: 1 });
    expect(cleanState(s).home.recall).toBe(5000);
    expect(apply(s, { t: 'recall' }, { now: 5000 + RECALL.cooldown })).toEqual({ ok: true });
  });

  it('is refused by the Worker inside the cooldown', async () => {
    const c = client();
    const id = (await c.call('POST', '/api/session')).data.account.id;
    await c.call('POST', '/api/econ', { body: { cid: 'rc1', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 6000 }] } });
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = 1e6;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    const r = await c.call('POST', '/api/econ', { body: { cid: 'rc1', acts: [{ n: 2, t: 'recall' }, { n: 3, t: 'lease', unit: 'brock', weeks: 1 }, { n: 4, t: 'recall' }, { n: 5, t: 'recall' }] } });
    expect(r.data.results.map((x) => x.ok === true || x.err)).toEqual(['locked', true, true, 'cooldown']);
  });
});
