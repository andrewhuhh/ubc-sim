import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../index.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';
import { mergeSection } from '../../src/net/savemerge.js';
import { ownedKeys } from '../../src/net/protocol.js';
import { PAYOUTS } from '../../src/economy/actions.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { levelUp } from './helpers.js';

// The client save module (src/net/saves.js) runs here against the real Worker. Each "device" has its own
// localStorage and module instance; they share an account by sharing the session cookie.

class Storage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
}

/** The actions every ledger queue on a device's storage still holds. */
const queued = (dev) => [...dev.ls.m].filter(([k]) => k.startsWith('ubcsim.ledger.a.')).map(([, v]) => JSON.parse(v));

const jar = { token: null };
let current = null;
const apiDown = { on: false, lose: false };
/** `drop`: PUTs whose answer is lost after the Worker took them. `before`: runs ahead of each PUT /api/save. */
const net = { drop: 0, before: null };

globalThis.document = { hidden: false, addEventListener() {} };
globalThis.fetch = async (url, init = {}) => {
  if (apiDown.on) throw new TypeError('Failed to fetch');
  const headers = new Headers(init.headers);
  if (current.token) headers.set('Cookie', SESSION_COOKIE + '=' + current.token);
  headers.set('CF-Connecting-IP', (current.ip ||= 'fd00::' + crypto.randomUUID().slice(-12).replace(/(.{4})(?=.)/g, '$1:')));
  if (init.method === 'PUT' && url.endsWith('/save') && net.before) await net.before(current.token);
  const res = await worker.fetch(new Request('https://ubcsim.test' + url, { method: init.method, headers, body: init.body }), env);
  if (init.method === 'PUT' && net.drop > 0) {
    net.drop--;
    throw new TypeError('Failed to fetch');
  }
  if (apiDown.lose && url.endsWith('/econ')) throw new TypeError('Failed to fetch');
  const set = res.headers.get('Set-Cookie');
  if (set) current.token = new RegExp(SESSION_COOKIE + '=([^;]+)').exec(set)[1];
  return res;
};

/** navigator.locks for the tabs of one browser: a lock is held until its callback's promise settles or the browser drops it. */
function browser() {
  const held = new Set();
  return {
    held,
    locks: {
      request(name, opts, cb) {
        if (typeof opts === 'function') [cb, opts] = [opts, {}];
        if (held.has(name)) return Promise.resolve(opts.ifAvailable ? cb(null) : undefined);
        held.add(name);
        return Promise.resolve(cb({ name })).finally(() => held.delete(name));
      },
    },
  };
}

/**
 * Boots a device: a fresh module instance over its storage, signed in to its account like connect() does.
 * `web` is the browser it runs in (navigator.locks, shared by its tabs); by default a fresh one, as after a reload.
 */
async function boot(dev, { online = true, web = browser() } = {}) {
  vi.resetModules();
  vi.stubGlobal('navigator', web ? { locks: web.locks } : {});
  const on = (dev.on = {});
  vi.stubGlobal('addEventListener', (type, fn) => (on[type] ||= []).push(fn));
  return use(dev, async () => {
    dev.mod = await import('../../src/net/saves.js');
    dev.acct = await import('../../src/net/account.js');
    dev.ledger = await import('../../src/net/ledger.js');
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
  apiDown.lose = false;
  Object.assign(net, { drop: 0, before: null });
  jar.token = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('saves: offline queue', () => {
  it('keeps changes made while the API is down and syncs them on the next connection', async () => {
    const a = device();
    apiDown.on = true;
    await boot(a, { online: false });
    await use(a, ({ saves }) => {
      saves.set('waypoints', [[1, 2]]);
      saves.set('stats', { 'fish.caught': 3 });
      saves.set('settings', { fov: 90 });
    });
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).dirty).toEqual({ waypoints: 1, notebook: 1 });

    apiDown.on = false;
    await boot(a);
    const got = await server(a);
    expect(got.version).toBe(1);
    expect(got.data.sections.waypoints.keys.waypoints).toEqual([[1, 2]]);
    expect(got.data.sections.notebook.keys.stats).toEqual({ 'fish.caught': 3 });
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).dirty).toEqual({});
    await use(a, ({ sync }) => expect(sync.pending).toBe(0));
  });

  it('keeps the queue when a write fails mid-session', async () => {
    const a = await boot(device());
    await use(a, ({ saves }) => saves.set('trials', { loop: { t: 61.2 } }));
    apiDown.on = true;
    await use(a, ({ flush }) => flush());
    await use(a, ({ sync }) => expect(sync).toMatchObject({ pending: 1, error: true }));
    apiDown.on = false;
    await use(a, ({ flush }) => flush());
    expect((await server(a)).data.sections.notebook.keys.trials).toEqual({ loop: { t: 61.2 } });
  });
});

describe('saves: two devices on one account', () => {
  it('merges a conflict per section and retries', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1, 'bike.top': 5 });
      await flush();
    });
    const b = await boot(device(a.token));
    await use(b, ({ saves }) => expect(saves.get('stats')).toEqual({ 'fish.caught': 1, 'bike.top': 5 }));

    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 3, 'bike.top': 5 });
      await flush();
    });
    const replaced = [];
    await use(b, async ({ saves, flush }) => {
      saves.onReplace('stats', (v) => replaced.push(v));
      saves.set('stats', { 'fish.caught': 2, 'bike.top': 9 });
      await flush();
    });

    const keys = Object.fromEntries(Object.values((await server(b)).data.sections).flatMap((s) => Object.entries(s.keys)));
    expect(keys.stats).toEqual({ 'fish.caught': 4, 'bike.top': 9 });
    expect(replaced.at(-1)).toEqual({ 'fish.caught': 4, 'bike.top': 9 });
    await use(b, ({ sync }) => expect(sync.pending).toBe(0));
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

describe('saves: lost answers and repeated conflicts', () => {
  const caught = async (dev) => (await server(dev)).data.sections.notebook.keys.stats['fish.caught'];
  const bump = (dev) => use(dev, ({ saves }) => saves.set('stats', { 'fish.caught': saves.get('stats', {})['fish.caught'] + 1 }));

  it('counts a write whose answer was lost once', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    await bump(a);
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    expect(await caught(a)).toBe(2);
    await bump(a);
    await use(a, ({ flush }) => flush());
    expect(await caught(a)).toBe(3);
    await use(a, ({ saves, sync }) => {
      expect(saves.get('stats')).toEqual({ 'fish.caught': 3 });
      expect(sync.pending).toBe(0);
    });
  });

  it('counts a write whose answer was lost once across a reload', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    await bump(a);
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    await bump(a);
    await boot(a);
    expect(await caught(a)).toBe(3);
  });

  /** Another device's writes straight to the Worker: `n` PUTs, each from its own writer id unless `writer` names one. */
  const others = async (token, n, writer) => {
    const req = (method, headers = {}, body) => worker.fetch(new Request('https://ubcsim.test/api/save', { method, headers: { Cookie: SESSION_COOKIE + '=' + token, ...headers }, body }), env);
    for (let i = 0; i < n; i++) {
      const { version } = await (await req('GET')).json();
      const put = await req('PUT', { 'If-Match': '"' + version + '"', 'Content-Type': 'application/json', 'Save-Write': (writer || 'other' + i) + ':w' + i }, JSON.stringify({ v: 2, sections: { waypoints: { v: 1, keys: { waypoints: [[i, 0]] } } } }));
      expect(put.status).toBe(200);
    }
  };

  it('counts a lost write once after a delay, a reload and 20 writes from other devices', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    await bump(a);
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    await bump(a);
    await others(a.token, 10, 'phone');
    await others(a.token, 10);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    await boot(a);
    expect(await caught(a)).toBe(3);
    await use(a, ({ sync }) => expect(sync.pending).toBe(0));
  });

  it('settles a lost write before sending again, even after failing offline', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    await bump(a);
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    apiDown.on = true;
    for (let i = 0; i < 6; i++) {
      await bump(a);
      await vi.advanceTimersByTimeAsync(130000);
    }
    await others(a.token, 3);
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(130000);
    expect(await caught(a)).toBe(8);
  });

  it('keeps both the local and the remote increments after a lost answer and 70 other writers', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1, 'bus.rides': 1 });
      await flush();
    });
    await use(a, ({ saves }) => saves.set('stats', { 'fish.caught': 2, 'bus.rides': 1 }));
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    await use(a, ({ saves }) => saves.set('stats', { 'fish.caught': 3, 'bus.rides': 1 }));
    const b = await boot(device(a.token));
    for (let i = 0; i < 70; i++) {
      await use(b, ({ saves, flush }) => {
        const s = saves.get('stats');
        saves.set('stats', { ...s, 'fish.caught': s['fish.caught'] + 1, 'bus.rides': s['bus.rides'] + 1 });
        return flush();
      });
      if (i % 10 === 9) await boot(b);
    }
    await others(a.token, 70);
    await boot(a);
    expect((await server(a)).data.sections.notebook.keys.stats).toEqual({ 'fish.caught': 73, 'bus.rides': 71 });
    await use(a, ({ saves }) => expect(saves.get('stats')).toEqual({ 'fish.caught': 73, 'bus.rides': 71 }));
    expect(a.ls.getItem('ubcsim.saveConflict')).toBeNull();
  }, 30000);

  it('retires the receipts this device has acknowledged', async () => {
    const a = await boot(device());
    for (let i = 1; i <= 3; i++) {
      await use(a, async ({ saves, flush }) => {
        saves.set('stats', { 'fish.caught': i });
        await flush();
      });
      await boot(a);
    }
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 4 });
      await flush();
    });
    expect(Object.keys((await server(a)).writes)).toHaveLength(1);
  });

  it('keeps a recoverable local copy when the server dropped the receipt', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    await bump(a);
    net.drop = 1;
    await use(a, ({ flush }) => flush());
    await bump(a);
    await others(a.token, 515);
    await boot(a);
    expect(await caught(a)).toBe(3);
    expect(JSON.parse(a.ls.getItem('ubcsim.saveConflict')).sections.notebook.stats).toEqual({ 'fish.caught': 3 });
  }, 30000);

  it('converges after four conflicts in a row once an old client stops writing', async () => {
    const a = await boot(device());
    await use(a, async ({ saves, flush }) => {
      saves.set('stats', { 'fish.caught': 1 });
      await flush();
    });
    let left = 4;
    net.before = async (token) => {
      if (!left) return;
      left--;
      const req = (method, headers = {}, body) => worker.fetch(new Request('https://ubcsim.test/api/save', { method, headers: { Cookie: SESSION_COOKIE + '=' + token, ...headers }, body }), env);
      const { version } = await (await req('GET')).json();
      const put = await req('PUT', { 'If-Match': '"' + version + '"', 'Content-Type': 'application/json' }, JSON.stringify({ v: 2, sections: { waypoints: { v: 1, keys: { waypoints: [[left, 0]] } } } }));
      expect(put.status).toBe(200);
    };
    await bump(a);
    await use(a, ({ flush }) => flush());
    expect(left).toBe(0);
    await vi.advanceTimersByTimeAsync(10000);
    const got = await server(a);
    expect(got.data.sections.notebook.keys.stats).toEqual({ 'fish.caught': 2 });
    expect(got.data.sections.waypoints.keys.waypoints).toEqual([[0, 0]]);
    await use(a, ({ saves, sync }) => {
      expect(saves.get('waypoints')).toEqual([[0, 0]]);
      expect(sync).toMatchObject({ pending: 0, error: false });
    });
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).version).toBe(got.version);
  });
});

describe('mergeSection rules', () => {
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


  it('without a base, keeps the larger counter instead of adding', () => {
    expect(mergeSection('notebook', null, { stats: { sold: 5 } }, { stats: { sold: 3, bus: 1 } })).toEqual({ stats: { sold: 5, bus: 1 } });
  });

  it('merges cultivated fungi by plant', () => {
    const p = (id) => ({ plantId: id, x: 1, z: 1 });
    expect(mergeSection('fungi', { cultivatedFungi: [p('a'), p('b')] }, { cultivatedFungi: [p('a'), p('c')] }, { cultivatedFungi: [p('b'), p('d')] }).cultivatedFungi).toEqual([p('d'), p('c')]);
  });
});

describe('ledger: the economy on a device', () => {
  const led = (dev, fn) => use(dev, () => fn(dev.ledger));

  it('replays what a device did offline through the server checks, then shows the server result', async () => {
    const a = device();
    apiDown.on = true;
    await boot(a, { online: false });
    await led(a, ({ act, economy }) => {
      expect(act({ t: 'earn', src: 'cairn', c: 500 }).ok).toBe(true);
      expect(act({ t: 'stash', it: { k: 'produce', id: 'garlic' } }).item.u).toBe(1);
      expect(economy().wallet.cents).toBe(500);
    });
    apiDown.on = false;
    await boot(a);
    await vi.advanceTimersByTimeAsync(1000);
    let got = await server(a);
    expect(got.data.sections.wallet.keys.wallet.cents).toBe(500);
    expect(got.data.sections.backpack.keys.backpack.items.map((e) => e.u)).toEqual([1]);

    const sold = await led(a, ({ act }) => act({ t: 'sell', shop: 'farm', us: [1], h: 12 }));
    await led(a, ({ economy }) => expect(economy().wallet.cents).toBe(500 + sold.c));
    await vi.advanceTimersByTimeAsync(1000);
    got = await server(a);
    expect(got.data.sections.wallet.keys.wallet.cents).toBe(500 + sold.c);
    expect(queued(a)).toEqual([]);
    expect(JSON.parse(a.ls.getItem('ubcsim.cloud')).version).toBe(got.version);
  });

  it('replaces a balance edited in localStorage with the server copy', async () => {
    const a = await boot(device());
    await led(a, ({ act }) => act({ t: 'earn', src: 'pong', c: 200 }));
    await vi.advanceTimersByTimeAsync(1000);
    const base = JSON.parse(a.ls.getItem('ubcsim.ledger.base'));
    base.wallet.cents = 9_000_000;
    a.ls.setItem('ubcsim.ledger.base', JSON.stringify(base));
    a.ls.setItem('ubcsim.wallet', JSON.stringify({ cents: 9_000_000, owned: [] }));
    await boot(a);
    await led(a, ({ economy }) => expect(economy().wallet.cents).toBe(200));
    expect(JSON.parse(a.ls.getItem('ubcsim.wallet')).cents).toBe(200);
  });

  it('starts a new account at the empty economy whatever the device held', async () => {
    const a = device();
    a.ls.setItem('ubcsim.wallet', JSON.stringify({ cents: 400000, owned: ['cap'] }));
    await boot(a);
    await vi.advanceTimersByTimeAsync(1000);
    await led(a, ({ economy }) => expect(economy().wallet).toEqual({ cents: 0, owned: [] }));
    expect((await server(a)).data?.sections?.wallet).toBeUndefined();
  });

  it('drops what the server refuses', async () => {
    const a = await boot(device());
    await led(a, ({ act, economy }) => {
      act({ t: 'earn', src: 'cairn', c: 100000 });
      expect(act({ t: 'earn', src: 'roulette', c: 100000 }).err).toBe('bad_source');
      expect(economy().wallet.cents).toBe(100000);
    });
    await vi.advanceTimersByTimeAsync(1000);
    await led(a, ({ economy }) => expect(economy().wallet.cents).toBe(PAYOUTS.cairn.max));
  });

  it('plays a server-only move with the queue, and changes nothing without it', async () => {
    const a = await boot(device());
    const box = BOX['tidewater-cloth'];
    const { parcelGate } = await import('../../src/economy/parcelgate.js');
    await led(a, ({ act }) => expect(act({ t: 'boxbuy', shop: box.shop, id: box.id, u: 5 })).toEqual({ ok: false, err: 'level' }));
    parcelGate.set('test', 1);
    await levelUp(a.acct.account.id);
    await led(a, ({ act }) => {
      act({ t: 'earn', src: 'bluechip', c: 5000 });
      expect(act({ t: 'boxbuy', shop: box.shop, id: box.id, u: 5 }).ok).toBe(true);
      expect(act({ t: 'open', u: 5 }).err).toBe('server_only');
    });
    const open = led(a, ({ request }) => request({ t: 'open', u: 5 }));
    await vi.advanceTimersByTimeAsync(100);
    const r = await open;
    expect(r.ok).toBe(true);
    expect(r.out.box).toBe(box.id);
    await led(a, ({ economy }) => {
      expect(economy().wallet.cents).toBe(5000 - box.intro);
      expect(economy().backpack.items).toEqual([]);
    });
    expect((await server(a)).data.sections.wallet.keys.wallet.cents).toBe(5000 - box.intro);
    expect(queued(a)).toEqual([]);
    apiDown.on = true;
    const again = led(a, ({ request }) => request({ t: 'open', u: 5 }));
    await vi.advanceTimersByTimeAsync(100);
    expect(await again).toEqual({ ok: false, err: 'offline' });
    await led(a, ({ economy }) => expect(economy().wallet.cents).toBe(5000 - box.intro));
    expect(queued(a)).toEqual([]);
  });
});

describe('ledger: tabs, devices and old queues', () => {
  const led = (dev, fn) => use(dev, () => fn(dev.ledger));
  /** Another tab of dev's browser (its storage), or another device (fresh storage) signed in to the same account; both keep dev's session cookie. */
  const tab = (dev, ls = dev.ls) => ({ ls, mod: null, get token() { return dev.token; }, set token(v) { dev.token = v; } });
  const other = (dev) => tab(dev, new Storage());
  const bag = async (dev) => (await server(dev)).data.sections.backpack.keys.backpack.items.map((e) => e.id);
  const cents = async (dev) => (await server(dev)).data?.sections.wallet?.keys.wallet.cents ?? 0;

  it('two tabs on one device queue apart offline and both reach the server', async () => {
    const web = browser();
    const a = await boot(device(), { web });
    const b = await boot(tab(a), { web });
    apiDown.on = true;
    await led(a, ({ act }) => {
      act({ t: 'earn', src: 'cairn', c: 500 });
      expect(act({ t: 'stash', it: { k: 'produce', id: 'garlic' } }).item.u).toBe(1);
    });
    await led(b, ({ act }) => {
      act({ t: 'earn', src: 'pong', c: 300 });
      expect(act({ t: 'stash', it: { k: 'produce', id: 'leek' } }).item.u).toBe(1);
      expect(act({ t: 'sell', shop: 'farm', us: [1] }).ok).toBe(true);
    });
    expect(queued(a)).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(5000);
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(70000);
    const got = await cents(a);
    expect(got).toBeGreaterThan(800);
    expect(await bag(a)).toEqual(['garlic']);
    expect(queued(a)).toEqual([]);
    await led(a, ({ economy }) => expect(economy().backpack.items.map((e) => e.id)).toEqual(['garlic']));
    await led(b, ({ economy }) => expect(economy().wallet.cents).toBe(got));
  });

  it('uses up the item a device made when another device took its uid first', async () => {
    const a = await boot(device());
    const b = await boot(other(a));
    apiDown.on = true;
    await led(a, ({ act }) => act({ t: 'stash', it: { k: 'produce', id: 'garlic' } }));
    await led(b, ({ act }) => {
      act({ t: 'stash', it: { k: 'produce', id: 'leek' } });
      expect(act({ t: 'take', us: [1] }).items.map((e) => e.id)).toEqual(['leek']);
    });
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(70000);
    expect(await bag(a)).toEqual(['garlic']);
    await led(b, ({ economy }) => expect(economy().backpack.items.map((e) => e.id)).toEqual(['garlic']));
  });

  it('follows the moved uid into a later batch', async () => {
    const a = await boot(device());
    const b = await boot(other(a));
    apiDown.on = true;
    await led(a, ({ act }) => act({ t: 'stash', it: { k: 'produce', id: 'garlic' } }));
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(5000);
    apiDown.on = true;
    await led(b, ({ act }) => {
      act({ t: 'stash', it: { k: 'produce', id: 'leek' } });
      for (let i = 0; i < 70; i++) act({ t: 'earn', src: 'cairn', c: 1 });
      act({ t: 'take', us: [1] });
    });
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(70000);
    expect(await bag(a)).toEqual(['garlic']);
    expect(await cents(a)).toBe(70);
  });

  it('sends every action queued offline, past the old 500-action limit', async () => {
    const a = device();
    apiDown.on = true;
    await boot(a, { online: false });
    await led(a, ({ act }) => {
      for (let i = 0; i < 600; i++) expect(act({ t: 'earn', src: 'cairn', c: 1 }).ok).toBe(true);
    });
    expect(queued(a)).toHaveLength(600);
    apiDown.on = false;
    await boot(a);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await cents(a)).toBe(600);
    expect(queued(a)).toEqual([]);
  });

  it('sends a queue left by the old single-queue ledger once, under its own cid', async () => {
    const a = await boot(device());
    const old = [{ t: 'earn', src: 'cairn', c: 300, n: 1, ts: Date.now(), seed: 1 }, { t: 'earn', src: 'pong', c: 200, n: 2, ts: Date.now(), seed: 2 }];
    await use(a, () => a.acct.call('POST', '/econ', { cid: 'oldtab1', acts: [{ t: 'earn', src: 'cairn', c: 300, n: 1 }] }));
    a.ls.setItem('ubcsim.ledger', JSON.stringify({ cid: 'oldtab1', n: 2, base: { wallet: { cents: 0, owned: [] } }, pending: old }));
    await boot(a);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(a)).toBe(500);
    expect(queued(a)).toEqual([]);
    await led(a, ({ economy }) => expect(economy().wallet.cents).toBe(500));

    const legacy = JSON.parse(a.ls.getItem('ubcsim.ledger'));
    expect(legacy.pending).toHaveLength(2);
    legacy.pending.push({ t: 'earn', src: 'cairn', c: 100, n: 3, ts: Date.now(), seed: 3 });
    a.ls.setItem('ubcsim.ledger', JSON.stringify({ ...legacy, n: 3 }));
    await boot(a);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(a)).toBe(600);
    await boot(a);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(a)).toBe(600);
  });

  it('sends a queue first delivered after 70 other tabs wrote, late, with a lost answer and a clock a year fast, once', async () => {
    const a = device();
    apiDown.on = true;
    vi.setSystemTime(Date.now() + 365 * 86400e3);
    const x = await boot(a, { online: false });
    await led(x, ({ act }) => {
      act({ t: 'earn', src: 'cairn', c: 300 });
      act({ t: 'stash', it: { k: 'produce', id: 'garlic' } });
    });
    vi.setSystemTime(Date.now() - 365 * 86400e3);
    apiDown.on = false;
    const other = await boot(tab(a, new Storage()));
    for (let i = 0; i < 70; i++) {
      const t = await boot(tab(a, new Storage()), { online: true });
      await led(t, ({ act }) => act({ t: 'earn', src: 'pong', c: 1 }));
      await vi.advanceTimersByTimeAsync(600);
    }
    expect(await cents(other)).toBe(70);
    apiDown.lose = true;
    await boot(tab(a));
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.lose = false;
    expect(await cents(other)).toBe(370);
    expect(queued(a)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(70000);
    await boot(tab(a));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(other)).toBe(370);
    expect(await bag(other)).toEqual(['garlic']);
    expect(queued(a)).toEqual([]);
  }, 30000);

  it('after a lost answer and a refresh, a uid still means the item the server holds there', async () => {
    const a = await boot(device());
    const b = await boot(other(a));
    await led(a, ({ act }) => act({ t: 'stash', it: { k: 'produce', id: 'garlic' } }));
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.lose = true;
    await led(b, ({ act }) => expect(act({ t: 'stash', it: { k: 'produce', id: 'leek' } }).item.u).toBe(1));
    await vi.advanceTimersByTimeAsync(1000);
    apiDown.lose = false;
    expect(await bag(a)).toEqual(['garlic', 'leek']);
    const sections = (await server(b)).data.sections;
    apiDown.on = true;
    await use(b, () => b.mod.owner.receive(ownedKeys(sections)));
    await led(b, ({ act, economy }) => {
      const shown = economy().backpack.items;
      const garlic = shown.find((e) => e.id === 'garlic').u, mine = shown.filter((e) => e.id === 'leek').at(-1).u;
      expect(act({ t: 'sell', shop: 'farm', us: [garlic] }).ok).toBe(true);
      expect(act({ t: 'take', us: [mine] }).items.map((e) => e.id)).toEqual(['leek']);
    });
    apiDown.on = false;
    await vi.advanceTimersByTimeAsync(70000);
    expect(await bag(a)).toEqual([]);
    expect(await cents(a)).toBeGreaterThan(0);
    expect(queued(a)).toEqual([]);
  });

  it('leaves a live tab its queue and takes over a closed one', async () => {
    const web = browser();
    const a = await boot(device(), { web });
    const b = await boot(tab(a), { web, online: false });
    await led(b, ({ act }) => act({ t: 'earn', src: 'cairn', c: 400 }));
    await boot(tab(a), { web });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(a)).toBe(0);
    expect(queued(a)).toHaveLength(1);
    web.held.clear();
    await boot(tab(a), { web });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await cents(a)).toBe(400);
    expect(queued(a)).toEqual([]);
  });

  it('without navigator.locks, sends a crashed tab\'s records and every later one of a live tab, each once', async () => {
    const a = await boot(device(), { web: null });
    const b = await boot(tab(a), { web: null, online: false });
    await led(b, ({ act }) => act({ t: 'earn', src: 'cairn', c: 400 }));
    for (const fn of a.on.storage || []) fn({ key: 'ubcsim.ledger.a.' });
    await vi.advanceTimersByTimeAsync(45000);
    expect(await cents(a)).toBe(400);
    expect(queued(a)).toEqual([]);
    await led(b, ({ act }) => act({ t: 'earn', src: 'pong', c: 100 }));
    expect(queued(a)).toHaveLength(1);
    await use(b, async () => {
      Object.assign(b.acct.account, { online: true, id: a.acct.account.id });
      await b.mod.startSaves();
    });
    await vi.advanceTimersByTimeAsync(40000);
    expect(await cents(a)).toBe(500);
    expect(queued(a)).toEqual([]);
    await led(b, ({ economy }) => expect(economy().wallet.cents).toBe(500));
  });
});

describe('ledger: server rolls', () => {
  it('resolves a request with the server roll and shows it', async () => {
    const a = await boot(device());
    const pending = use(a, () => a.ledger.request({ t: 'forage', id: 'chanterelle', kg: 50 }));
    await vi.advanceTimersByTimeAsync(100);
    const r = await pending;
    expect(r.ok).toBe(true);
    expect(r.kg).toBeLessThan(50);
    await use(a, () => {
      const s = a.ledger.economy();
      expect(s.fungi).toEqual({ count: 1, best: { chanterelle: r.kg } });
      expect(s.backpack.items.map((e) => e.kg)).toEqual([r.kg]);
    });
  });
});

