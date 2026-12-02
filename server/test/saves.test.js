import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../index.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';
import { mergeSection } from '../../src/net/savemerge.js';

// The client save module (src/net/saves.js) runs here against the real Worker. Each "device" has its own
// localStorage and module instance; they share an account by sharing the session cookie.

class Storage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

const jar = { token: null };
let current = null;
const apiDown = { on: false };

globalThis.document = { hidden: false, addEventListener() {} };
globalThis.fetch = async (url, init = {}) => {
  if (apiDown.on) throw new TypeError('Failed to fetch');
  const headers = new Headers(init.headers);
  if (current.token) headers.set('Cookie', SESSION_COOKIE + '=' + current.token);
  const res = await worker.fetch(new Request('https://ubcsim.test' + url, { method: init.method, headers, body: init.body }), env);
  const set = res.headers.get('Set-Cookie');
  if (set) current.token = new RegExp(SESSION_COOKIE + '=([^;]+)').exec(set)[1];
  return res;
};

/** Boots a device: a fresh module instance over its storage, signed in to its account like connect() does. */
async function boot(dev, { online = true } = {}) {
  vi.resetModules();
  return use(dev, async () => {
    dev.mod = await import('../../src/net/saves.js');
    dev.acct = await import('../../src/net/account.js');
    if (online) {
      const r = await dev.acct.call('POST', '/session');
      Object.assign(dev.acct.account, { online: true, id: r.data.account.id });
      await dev.mod.startSaves();
    }
    return dev;
  });
}

async function use(dev, fn) {
  current = dev;
  globalThis.localStorage = dev.ls;
  return fn(dev.mod);
}

const device = (token = null) => ({ ls: new Storage(), token, mod: null });
const server = async (dev) => use(dev, async () => (await dev.acct.call('GET', '/save')).data);

beforeEach(() => {
  vi.useFakeTimers();
  apiDown.on = false;
  jar.token = null;
});
afterEach(() => vi.useRealTimers());

describe('saves: offline queue', () => {
  it('keeps changes made while the API is down and syncs them on the next connection', async () => {
    const a = device();
    apiDown.on = true;
    await boot(a, { online: false });
    await use(a, ({ saves }) => {
      saves.set('wallet', { cents: 500, owned: ['rod'] });
      saves.set('stats', { 'fish.caught': 3 });
      saves.set('settings', { fov: 90 });
    });
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).dirty).toEqual({ wallet: 1, notebook: 1 });

    apiDown.on = false;
    await boot(a);
    const got = await server(a);
    expect(got.version).toBe(1);
    expect(got.data.sections.wallet.keys.wallet).toEqual({ cents: 500, owned: ['rod'] });
    expect(got.data.sections.notebook.keys.stats).toEqual({ 'fish.caught': 3 });
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).dirty).toEqual({});
    await use(a, ({ sync }) => expect(sync.pending).toBe(0));
  });

  it('keeps the queue when a write fails mid-session', async () => {
    const a = await boot(device());
    await use(a, ({ saves }) => saves.set('fungi', { count: 2, best: { chanterelle: 1.1 } }));
    apiDown.on = true;
    await use(a, ({ flush }) => flush());
    await use(a, ({ sync }) => expect(sync).toMatchObject({ pending: 1, error: true }));
    apiDown.on = false;
    await use(a, ({ flush }) => flush());
    expect((await server(a)).data.sections.fungi.keys.fungi).toEqual({ count: 2, best: { chanterelle: 1.1 } });
  });
});

describe('saves: two devices on one account', () => {
  it('merges a conflict per section and retries', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1, 'bike.top': 5 });
      saves.set('wallet', { cents: 1000, owned: [] });
      saves.set('fishbook', { v: 1, total: 1, species: { salmon: { n: 1, kg: 2 } } });
      await flush();
    });
    const b = await boot(device(a.token));
    await use(b, ({ saves }) => expect(saves.get('stats')).toEqual({ 'fish.caught': 1, 'bike.top': 5 }));

    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 3, 'bike.top': 5 });
      saves.set('wallet', { cents: 1200, owned: ['rod'] });
      await flush();
    });
    const replaced = [];
    await use(b, async ({ saves, flush }) => {
      saves.onReplace('stats', (v) => replaced.push(v));
      saves.set('stats', { 'fish.caught': 2, 'bike.top': 9 });
      saves.set('wallet', { cents: 1500, owned: ['hat'] });
      saves.set('fishbook', { v: 1, total: 2, species: { salmon: { n: 1, kg: 2 }, cod: { n: 1, kg: 1 } } });
      await flush();
    });

    const keys = Object.fromEntries(Object.values((await server(b)).data.sections).flatMap((s) => Object.entries(s.keys)));
    expect(keys.stats).toEqual({ 'fish.caught': 4, 'bike.top': 9 });
    expect(keys.wallet).toEqual({ cents: 1200, owned: ['hat', 'rod'] });
    expect(keys.fishbook.species).toEqual({ salmon: { n: 1, kg: 2 }, cod: { n: 1, kg: 1 } });
    expect(replaced.at(-1)).toEqual({ 'fish.caught': 4, 'bike.top': 9 });
    await use(b, ({ saves, sync }) => {
      expect(saves.get('wallet').cents).toBe(1200);
      expect(sync.pending).toBe(0);
    });
  });

  it('a new device adopts the account copy instead of its own empty one', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('trials', { loop: { t: 61.2 } });
      await flush();
    });
    const b = await boot(device(a.token));
    await use(b, ({ saves }) => expect(saves.get('trials')).toEqual({ loop: { t: 61.2 } }));
    expect(b.ls.getItem('ubcsim.trials')).toBe(JSON.stringify({ loop: { t: 61.2 } }));
  });
});

describe('mergeSection rules', () => {
  const bag = (next, ...items) => ({ backpack: { v: 1, next, items: items.map(([u, id]) => ({ u, k: 'catch', id })) } });

  it('adds counters, keeps bests and unions discoveries', () => {
    const base = { stats: { sold: 2, 'shop.sale': 50 }, handbook: { found: { farm: 10 }, unread: ['farm'] } };
    const local = { stats: { sold: 5, 'shop.sale': 90 }, handbook: { found: { farm: 10, dance: 30 }, unread: ['farm', 'dance'] } };
    const remote = { stats: { sold: 4, 'shop.sale': 70, bus: 1 }, handbook: { found: { farm: 10, pong: 20 }, unread: ['pong'] } };
    expect(mergeSection('notebook', base, local, remote)).toEqual({
      stats: { sold: 7, 'shop.sale': 90, bus: 1 },
      handbook: { found: { farm: 10, pong: 20, dance: 30 }, unread: ['farm', 'dance', 'pong'] },
    });
  });

  it('keeps the better record and the lower time', () => {
    const merged = mergeSection('notebook', { archery: { total: 10 }, trials: {} }, { archery: { total: 40, xs: 1 }, trials: { a: { t: 50 } } }, { archery: { total: 30, xs: 4 }, trials: { a: { t: 45 } } });
    expect(merged.archery).toEqual({ total: 40, xs: 1 });
    expect(merged.trials).toEqual({ a: { t: 45 } });
  });

  it('unions owned outfits and keeps the better unlock records', () => {
    const base = { wardrobe: { v: 1, owned: [], best: { air: 10, speed: 20 } } };
    const m = mergeSection('wardrobe', base, { wardrobe: { v: 1, owned: ['web'], best: { air: 130, speed: 30 } } }, { wardrobe: { v: 1, owned: ['bolt'], best: { air: 40, speed: 90 } } });
    expect(m.wardrobe.owned.sort()).toEqual(['bolt', 'web']);
    expect(m.wardrobe.best).toEqual({ air: 130, speed: 90 });
  });

  it('lets the server win the balance', () => {
    const m = mergeSection('wallet', { wallet: { cents: 100, owned: [] } }, { wallet: { cents: 900, owned: ['a'] } }, { wallet: { cents: 50, owned: [] } });
    expect(m.wallet).toEqual({ cents: 50, owned: ['a'] });
  });

  it('merges the backpack by item and renumbers uid collisions', () => {
    const m = mergeSection('backpack', bag(3, [1, 'a'], [2, 'b']), bag(4, [1, 'a'], [3, 'c']), bag(4, [1, 'a'], [2, 'b'], [3, 'd']));
    expect(m.backpack.items.map((it) => [it.u, it.id])).toEqual([[1, 'a'], [3, 'd'], [4, 'c']]);
    expect(m.backpack.next).toBe(5);
  });

  it('without a base, keeps the larger counter instead of adding', () => {
    expect(mergeSection('fungi', null, { fungi: { count: 5, best: { a: 1 } } }, { fungi: { count: 3, best: { a: 2, b: 1 } } })).toEqual({ fungi: { count: 5, best: { a: 2, b: 1 } } });
    expect(mergeSection('wallet', null, { wallet: { cents: 900, owned: [] } }, { wallet: { cents: 50, owned: [] } }).wallet.cents).toBe(900);
  });

  it('merges cultivated fungi by plant', () => {
    const p = (id) => ({ plantId: id, x: 1, z: 1 });
    expect(mergeSection('fungi', { cultivatedFungi: [p('a'), p('b')] }, { cultivatedFungi: [p('a'), p('c')] }, { cultivatedFungi: [p('b'), p('d')] }).cultivatedFungi).toEqual([p('d'), p('c')]);
  });
});
