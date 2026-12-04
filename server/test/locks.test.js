import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { AUTO_DEFAULT, rarityOf, pieceRarity, cleanRules } from '../../src/economy/locks.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';

const noon = Date.UTC(2026, 0, 12, 20);
const ctx = { now: noon };
const herring = (u, extra = {}) => ({ k: 'catch', id: 'herring', kg: 0.2, u, at: 1, ...extra });
const trophy = (u, extra = {}) => ({ k: 'trophy', id: 'kraken', u, at: 1, ...extra });
const state = (items, pieces = []) => {
  const s = fresh();
  s.backpack.items = items;
  s.backpack.next = 100;
  s.closet.pieces = pieces;
  return s;
};

describe('item locks', () => {
  it('names a rarity for fish, grown and foraged tiers, trophies and pieces', () => {
    expect(rarityOf(herring(1))).toBe('common');
    expect(rarityOf(trophy(1))).toBe('fabled');
    expect(rarityOf({ k: 'produce', id: 'garlic' })).toBe(null);
    expect(pieceRarity({ id: 'curio.l.dapper' })).toBe('legendary');
    expect(cleanRules(['r:fabled', 'r:fabled', 'nope', 'c:fish', 'shiny'])).toEqual(['r:fabled', 'c:fish', 'shiny']);
    expect(cleanRules('r:fabled')).toBe(null);
  });

  it('refuses to sell a locked item or piece, and sells it again once unlocked', () => {
    const s = state([herring(1), herring(2)], [{ u: 'aaaaaaaa', id: 'curio.l.dapper', w: 0.1, s: 1, at: 1 }]);
    expect(apply(s, { t: 'lock', us: [1], ps: ['aaaaaaaa'], on: true }, ctx)).toMatchObject({ ok: true, n: 2 });
    expect(s.backpack.items[0].lk).toBe(1);
    expect(apply(s, { t: 'sell', shop: 'chef', us: [1, 2] }, ctx)).toEqual({ ok: false, err: 'locked' });
    expect(s.backpack.items.length).toBe(2);
    expect(apply(s, { t: 'piecesell', shop: 'chef', us: ['aaaaaaaa'] }, ctx)).toEqual({ ok: false, err: 'locked' });
    expect(apply(s, { t: 'sell', shop: 'chef', us: [2] }, ctx).ok).toBe(true);
    expect(apply(s, { t: 'lock', us: [1], ps: ['aaaaaaaa'], on: false }, ctx).ok).toBe(true);
    expect('lk' in s.backpack.items[0]).toBe(false);
    expect(apply(s, { t: 'sell', shop: 'chef', us: [1] }, ctx).ok).toBe(true);
    expect(apply(s, { t: 'piecesell', shop: 'chef', us: ['aaaaaaaa'] }, ctx).ok).toBe(true);
  });

  it('refuses a lock naming nothing, a missing item or one twice', () => {
    const s = state([herring(1)]);
    expect(apply(s, { t: 'lock', us: [], on: true }, ctx).err).toBe('bad_item');
    expect(apply(s, { t: 'lock', us: [9], on: true }, ctx).err).toBe('bad_item');
    expect(apply(s, { t: 'lock', us: [1, 1], on: true }, ctx).err).toBe('bad_item');
    expect(apply(s, { t: 'lock', ps: ['zzzzzzzz'], on: true }, ctx).err).toBe('bad_item');
  });

  it('locks a saved backpack\'s Fabled once, when it has no rules yet, and keeps locks through a reload', () => {
    const old = { backpack: { v: 1, next: 3, items: [herring(1), trophy(2)] } };
    const s = cleanState(old);
    expect(s.backpack.auto).toEqual(AUTO_DEFAULT);
    expect(s.backpack.items.map((x) => !!x.lk)).toEqual([false, true]);
    apply(s, { t: 'lock', us: [2], on: false }, ctx);
    const again = cleanState(JSON.parse(JSON.stringify(s)));
    expect(again.backpack.items.map((x) => !!x.lk)).toEqual([false, false]);
    const off = cleanState({ backpack: { v: 1, next: 3, items: [trophy(1)], auto: [] } });
    expect(off.backpack.auto).toEqual([]);
    expect(off.backpack.items[0].lk).toBe(undefined);
    expect(cleanState({ closet: { v: 2, pieces: [{ u: 'aaaaaaaa', id: 'curio.l.dapper', w: 0.1, s: 1, at: 1, lk: 1 }] } }).closet.pieces[0].lk).toBe(1);
  });

  it('auto-locks new items that match, and what already matches when a rule is switched on, never unlocking', () => {
    const s = state([herring(1), { k: 'produce', id: 'garlic', u: 2, at: 1 }]);
    expect(apply(s, { t: 'autolock', rules: ['r:fabled', 'c:produce'] }, ctx)).toMatchObject({ ok: true, n: 1 });
    expect(s.backpack.items.map((x) => !!x.lk)).toEqual([false, true]);
    expect(apply(s, { t: 'stash', it: { k: 'produce', id: 'garlic' } }, ctx).item.lk).toBe(1);
    expect(apply(s, { t: 'autolock', rules: ['r:fabled'] }, ctx)).toMatchObject({ ok: true, n: 0 });
    expect(s.backpack.items.filter((x) => x.lk).length).toBe(2);
    expect(apply(s, { t: 'stash', it: { k: 'produce', id: 'garlic' } }, ctx).item.lk).toBe(undefined);
    expect(apply(s, { t: 'autolock', rules: 'r:fabled' }, ctx).err).toBe('bad_rules');
  });

  it('auto-locks an opened piece by its rarity or the clothing rule', () => {
    const s = state([{ k: 'box', id: Object.keys(BOX)[0], u: 1, at: 1 }]);
    apply(s, { t: 'autolock', rules: ['c:clothing'] }, ctx);
    const r = apply(s, { t: 'open', u: 1 }, { ...ctx, server: true, rand: seeded(7) });
    expect(r.ok).toBe(true);
    expect(s.closet.pieces[0].lk).toBe(1);
  });
});

const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  c.id = r.data.account.id;
  return c;
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'lk', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
async function plant(c, sections) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  for (const [name, keys] of Object.entries(sections)) data.sections[name] = { v: 1, keys: { ...data.sections[name]?.keys, ...keys } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
}
const bag = async (c) => (await c.call('GET', '/api/save')).data.data.sections.backpack.keys.backpack;

describe('locks on POST /api/econ', () => {
  it('migrates a live backpack\'s Fabled to locked, refuses the sale, and stores locks and rules', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'earn', src: 'bluechip', c: 100 }]);
    await plant(c, { backpack: { backpack: { v: 1, next: 4, items: [herring(1), trophy(2), herring(3)] } } });
    const r = await send(c, [
      { t: 'sell', shop: 'curio', us: [2] },
      { t: 'lock', us: [1], on: true },
      { t: 'sell', shop: 'chef', us: [1, 3] },
      { t: 'sell', shop: 'chef', us: [3] },
      { t: 'autolock', rules: ['r:fabled', 'shiny'] },
    ]);
    expect(r.data.results.map((x) => x.err ?? x.ok)).toEqual(['locked', true, 'locked', true, true]);
    const b = await bag(c);
    expect(b.auto).toEqual(['r:fabled', 'shiny']);
    expect(b.items.map((x) => [x.u, !!x.lk])).toEqual([[1, true], [2, true]]);
  });
});
