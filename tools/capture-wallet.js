// The wallet's displays over the real ledger (net/ledger.js) and Marketplace (net/market.js), against an in-page stand-in
// for /api/econ and /api/market that holds the server's economy: the HUD wallet (ui/cash.js), the phone's Bank widget
// and the Bank app (ui/phone/bank.js). ui=wallet[&arg=market|home|bank] opens the Marketplace (default), the home screen
// or the Bank (and the Profile app's Wallet row and coin-flip line through openProfile). window.__wallet drives it for tools/wallet-test.mjs: sale(id) pays one of your listings on the server as
// another player's buy would, hold()/release() keep a casino reveal's wallet hold on, sync() fetches the server's copy, shows() reads every display and the server's balance.
export async function wallet(arg = 'market', frames) {
  localStorage.clear();
  const [{ fresh, apply }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
  const at = Date.now(), H = 3600e3;
  const s = { ...fresh(), wallet: { cents: 50000, owned: [] } };
  store.set('ledger.base', s);
  const [{ Cash }, { Phone }, { bankApp }, { profileApp }, { Market }, { marketApp }, ledger, { account }, { owner }, { money }, { buyBag }, { holdWallet }, html] = await Promise.all([
    import('../src/ui/cash.js'), import('../src/ui/phone/phone.js'), import('../src/ui/phone/bank.js'), import('../src/ui/phone/profile.js'), import('../src/net/market.js'), import('../src/ui/phone/market.js'),
    import('../src/net/ledger.js'), import('../src/net/account.js'), import('../src/net/saves.js'), import('../src/economy/format.js'), import('../src/economy/inventory.js'), import('../src/economy/wallet.js'), fetch('index.html').then((r) => r.text())]);
  const srv = { s: JSON.parse(JSON.stringify(s)), v: 1, seen: {}, rows: [
    { id: 'a1', item: { k: 'catch', id: 'coho', kg: 4.2, at }, c: 1500, ref: 1091, state: 'open', until: at + 50 * H, mine: false, seller: { code: 'KELP', name: 'kelpie' } },
    { id: 'm1', item: { k: 'fungi', id: 'chanterelle', kg: 0.8, at }, c: 6800, ref: 4500, fee: 680, state: 'open', until: at + 90 * H, mine: true },
    { id: 'm2', item: { k: 'catch', id: 'chinook', kg: 9.1, at }, c: 4200, ref: 3000, fee: 420, state: 'open', until: at + 90 * H, mine: true },
  ] };
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
  const listing = () => ({ open: srv.rows.filter((r) => r.state === 'open'), mine: srv.rows.filter((r) => r.mine), bought: [], max: 10 });
  const real = window.fetch;
  window.fetch = async (url, o = {}) => {
    const p = new URL(url, location.href).pathname, body = o.body ? JSON.parse(o.body) : null;
    if (p === '/api/econ') {
      let seen = srv.seen[body.cid] || 0;
      const results = [];
      for (const a of body.acts) {
        if (a.n <= seen) continue;
        results.push({ n: a.n, ...apply(srv.s, a, { now: Date.now(), server: true }) });
        seen = a.n;
      }
      srv.seen[body.cid] = seen;
      srv.v++;
      return json({ version: srv.v, from: srv.v - 1, seen, sections: { all: { keys: srv.s } }, results, sk: 0 });
    }
    if (p === '/api/market') {
      if (o.method === 'POST' && body?.action === 'buy') {
        const r = srv.rows.find((x) => x.id === body.id && x.state === 'open' && !x.mine);
        if (!r || r.c !== body.c) return json({ error: 'gone' }, 409);
        if (srv.s.wallet.cents < r.c) return json({ error: 'funds' }, 402);
        srv.s.wallet.cents -= r.c;
        srv.s.backpack.items.push({ ...r.item, u: srv.s.backpack.next++ });
        Object.assign(r, { state: 'paid', bought: true, sold: Date.now() });
        return json({ row: r, ...listing() });
      }
      return json(listing());
    }
    return real(url, o);
  };

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cashEl = doc.getElementById('cash');
  document.body.append(cashEl);
  new Cash(cashEl);
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  document.body.append(root);
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
  const transfers = { loaded: true, verified: true, left: 50000, open: [], history: [], get waiting() { return []; }, listen() {}, refresh: async () => {} };
  const social = { ready: true, friends: new Map(), name: () => null, listen() {} };
  phone.addApp(bankApp({ transfers, social, mask: (t) => t, open: noop }));
  const noopFn = () => {};
  const pfSocial = { ready: true, code: 'SAM', friends: new Map(), online: new Map(), listen() {}, name: () => null, relation: (c) => (c === 'KELP' ? 'friend' : null), act: async () => null, player: async () => ({ code: 'SAM', level: 1, races: [], fish: [], peak: 0, worth: 0 }) };
  const profile = profileApp({ social: pfSocial, me: () => null, people: { find: () => null }, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false, challenge: () => '' }, marks: { pinned: () => false }, toast: noopFn, done: noopFn, message: noopFn, call: noopFn, ping: noopFn, open: noopFn });
  phone.addApp(profile);
  const market = new Market(), toasts = [];
  phone.addApp(marketApp({ market, toast: (t) => toasts.push(t), sound: null, tips: null, carsOn: true }));
  account.online = true;
  owner.start();
  if (arg === 'home') phone.home();
  else phone.openApp(arg === 'bank' ? 'bank' : 'market');
  window.__wallet = {
    phone, market, toasts, buyBag, sync: ledger.sync, profile,
    hold: () => { window.__wallet.release = holdWallet(60000); },
    release: () => window.__wallet.release?.(),
    openProfile(self) { profile.show(self ? { self: true } : { code: 'KELP', name: 'kelpie' }); phone.openApp('profile'); },
    sale(id) {
      const r = srv.rows.find((x) => x.id === id);
      srv.s.wallet.cents += r.c - r.fee;
      Object.assign(r, { state: 'paid', sold: Date.now(), buyer: 'Kelpie' });
    },
    shows: () => ({
      server: money(srv.s.wallet.cents),
      hud: document.querySelector('#cash b span').textContent,
      widget: phone.el.bal.querySelector('b').textContent,
      profile: phone.app === 'profile' ? [...document.querySelectorAll('.pf-recs li')].find((li) => li.firstChild.textContent === 'Wallet')?.querySelector('b').textContent ?? null : null,
      flip: phone.app === 'profile' ? document.querySelector('.pf-note')?.textContent.replace('You have ', '') ?? null : null,
      bank: phone.app === 'bank' ? document.querySelector('[data-app="bank"] .bk-top b')?.textContent ?? null : null,
    }),
  };
  await new Promise((done) => setTimeout(done, 300));
  await frames(2);
}
