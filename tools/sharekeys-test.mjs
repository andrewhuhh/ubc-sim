import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Share invite link and Copy code on desktop (AGA-583 follow-up): the real net/invite.js shareInvite and the real
// Friends, Nearby, Party, Profile apps and Party HUD in the isolated capture page. Clipboard, share sheet and /api are
// stubbed in the page; the router aborts every other request that is not a local GET.
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];

async function check(width, height, deviceScaleFactor) {
  const touch = deviceScaleFactor > 1;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (route.request().method() !== 'GET' || origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world)\.js$/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=courier&arg=jobs');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, held } = window.__courier;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const { friendsApp } = await import('/src/ui/phone/friends.js');
    const { nearApp } = await import('/src/ui/phone/near.js');
    const { people } = await import('/src/ui/phone/people.js');
    const { partyApp } = await import('/src/ui/phone/party.js');
    const { messagesApp } = await import('/src/ui/phone/messages.js');
    const { PartyHud } = await import('/src/ui/partyhud.js');
    const { TableRail } = await import('/src/activities/casino/rail.js');
    const { TOUCH } = await import('/src/core/quality.js');
    const noop = () => {};
    const { shareInvite, warm } = await import('/src/net/invite.js');
    const { account } = await import('/src/net/account.js');
    const { profileApp } = await import('/src/ui/phone/profile.js');
    const clips = [], shares = [], posts = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { clips.push(t); } } });
    navigator.share = async (d) => { shares.push(d.url); };
    const realFetch = window.fetch;
    window.fetch = async (url, o = {}) => {
      const path = new URL(url, location.href).pathname;
      if (!path.startsWith('/api/')) return realFetch(url, o);
      posts.push((o.method || 'GET') + ' ' + path + ' ' + (o.body || ''));
      if (path === '/api/invite' && o.method === 'POST' && o.body === '{}') return new Response(JSON.stringify({ token: 'tok' + posts.length, expires: Date.now() + 864e5 }), { headers: { 'Content-Type': 'application/json' } });
      return new Response('{}', { status: 404 });
    };
    account.online = true;
    const inviteFriend = Object.assign(() => shareInvite({ toast: () => {}, room: null }), { warm });
    const actions = [];
    const log = (act, code = '') => { actions.push(act + (code ? ':' + code : '')); };
    const listeners = {};
    const listen = (event, cb) => (listeners[event] ??= []).push(cb);
    const emit = (event) => listeners[event]?.forEach((cb) => cb());
    const peers = ['Maya', 'Lin', 'Sam', 'Nic', 'Luna', 'Jo', 'Will', 'Ivy', 'Noah', 'Ann', 'Jan', 'Drew', 'Kim', 'Tom'].map((name, i) => ({ code: 'C' + i, name, state: { x: i, z: 0 } }));
    const net = { status: 'online', peers: new Map(peers.map((p) => [p.code, p])) };
    const social = {
      ready: true, code: 'CMINE', listen, online: new Map([['C0', { room: 'ubc', x: 3, z: 4 }]]),
      incoming: [peers[1]], outgoing: [peers[2]], blocked: [peers[3]], friends: new Map([['C0', peers[0]], ['C4', peers[4]]]),
      isFriend: (code) => social.friends.has(code),
      relation(code) { return social.isFriend(code) ? 'friend' : ['incoming', 'outgoing', 'blocked'].find((k) => this[k].some((p) => p.code === code)); },
      threads: peers.map((p) => ({ ...p, last: { body: 'See you at the fountain!', at: Date.now() } })),
      name: (code) => net.peers.get(code).name, conversation: async (code) => { log('open', code); return []; },
      markRead: noop, act: async (act, code) => log(act, code), send: async (code) => { log('send', code); return {}; },
    };
    const visits = { offer: (code) => code === 'C0' ? 'invite' : null, invite: async (c) => log('visit', c), ask: async (c) => log('ask', c), isGuest: (c) => c === 'C1', remove: (c) => log('remove', c) };
    const common = { social, invite: inviteFriend, me: () => ({ name: 'Jamie' }), toast: noop, profile: (c) => log('profile', c), message: (c) => log('message', c), visits };
    const party = {
      id: 'A', size: 1, ready: true, leading: true, lead: 'CMINE', members: [{ code: 'CMINE', name: 'Jamie', on: true }], call: new Map(),
      canInvite: true, invites: new Map([['C4', { name: 'Luna', n: 2, at: performance.now() }]]), listen, peerOf: () => null,
      has: (c) => party.members.some((m) => m.code === c), invite: (c) => log('invite', c), accept: (c) => log('yes', c), decline: (c) => log('no', c), kick: (c) => log('kick', c), leave: () => log('leave'),
    };
    const call = { on: false, join() { this.on = true; log('join'); }, mute() { this.muted = !this.muted; log('mute'); }, leave() { this.on = false; log('hang'); } };
    if (TOUCH) document.documentElement.style.cssText = '--ui-safe-t:40px;--ui-safe-b:24px';
    const hud = document.body.appendChild(document.createElement('div'));
    hud.id = 'hud';
    hud.innerHTML = '<div id="party-hud" class="ui-card" role="button" aria-label="Party"></div>';
    const leave = () => {};
    const rail = new TableRail((act) => log(act), leave);
    const table = async (on) => {
      if (!on) {
        popEsc(leave);
        return rail.hide();
      }
      pushEsc(leave);
      pushEsc(held.esc);
      const ctx = { state: () => 'play', phoneEsc: () => held.active === 'phone' ? held.esc : null };
      rail.show({ b: { id: 'test' }, fest: { ctx }, view: () => ({ rows: [[{ a: 'raise', label: 'Raise' }]] }) });
      await Promise.all(rail.el.getAnimations().map((a) => a.finished));
    };
    K.context(() => { throw Error('binding lookup during mount'); });
    const partyHud = new PartyHud({ party, call, chat: { command: noop }, me: () => social.code, root: hud.firstChild, talking: () => false, share: inviteFriend,
      open: () => { phone.openApp('party'); held.open('phone'); phone.root.classList.add('held-in'); }, free: () => !held.active && !phone.ctx.shortcutBusy() });
    partyHud.draw();
    const list = { rows: new Map(), listen: (cb) => listen('list', cb), watch: noop };
    phone.addApp(nearApp({ ...common, mp: { net }, list, people: people({ net, list, social, me: () => ({ x: 0, z: 0 }) }) }));
    phone.addApp(friendsApp({ ...common, wave: { canWave: () => true, wave: (c) => log('wave', c) }, call: (c) => log('call', c), where: () => ({ room: 'ubc', x: 0, z: 0 }), marks: { pinned: () => false, toggle: (c) => log('pin', c) }, ping: (c) => log('ping', c) }));
    const crew = { refresh: async () => {}, list: () => [peers[0]] };
    phone.addApp(partyApp({ ...common, party, net, call, crew, player: { pos: { x: 0, z: 0 } }, look: noop, me: () => social.code }));
    const profile = profileApp({ social: Object.assign(social, { player: async () => ({ code: 'CMINE', level: 3, bio: '' }) }), wave: social, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false }, people: { dist: () => 0, find: () => null, peer: () => null }, message: noop, call: noop, marks: { pinned: () => false }, ping: noop, toast: noop, done: noop, open: (id) => phone.openApp(id), me: () => ({ name: 'Jamie' }) });
    phone.addApp(profile);
    window.openSelf = async () => { profile.show({ self: true }); phone.openApp('profile'); await new Promise((r) => setTimeout(r, 100)); };
    phone.addApp(messagesApp({ social, safety: { show: (s) => s, reported: new Set(), mute: noop }, isOpen: () => phone.app === 'messages', toast: noop }));
    K.context(() => ({ table: !!rail.game }));
    phone.ctx.shortcutBusy = () => !!window.busy;
    const obj = held.objs.get('phone');
    obj.onClose = () => phone.onClose();
    obj.onKey = (e) => {
      if (!K.is(e, 'players')) return phone.onKey(e, held.esc);
      if (!e.repeat) phone.app === 'near' ? held.close() : phone.openApp('near');
      return true;
    };
    addEventListener('keydown', (e) => {
      if (opensChat(e, true)) log('chat');
      else if (e.target.matches?.('input, select, textarea') || !(held.keydown(e) || partyHud.onKey(e))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    const sync = () => { phone.syncShortcuts(held.esc); partyHud.syncShortcut(); };
    Object.assign(window, { clips, shares, posts, phone, held, partyHud, K, social, visits, actions, party, peers, net, emit, table, sync, modal: (on) => (on ? pushEsc : popEsc)(noop) });
  });
  const sync = () => page.evaluate(() => sync());
  const app = async (id) => { await page.evaluate((key) => phone.openApp(key), id); await sync(); };
  const press = async (...keys) => { for (const k of keys) { await page.keyboard.press(k); await sync(); await page.waitForTimeout(30); } };
  const effects = () => page.evaluate(() => ({ clips: clips.splice(0), shares: shares.splice(0), posts: posts.splice(0), actions: actions.splice(0) }));
  const none = { clips: [], shares: [], posts: [], actions: [] };
  const cap = (selector) => page.locator('.ph-view:not([hidden]) ' + selector).evaluate((el) => getComputedStyle(el, '::before').display === 'none' ? null : el.dataset.keycap || null);
  const shot = async (name, target = '.ph-device') => {
    if (process.env.SHOTS) await page.locator(target).screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png` });
  };
  const link = (tok) => 'http://capture.test/tools/capture.html?i=' + tok;
  await app('friends');
  const opened = await effects();
  assert.deepEqual([opened.clips, opened.shares, opened.actions], [[], [], []]);
  assert.deepEqual(opened.posts, ['POST /api/invite {}']);
  if (touch) {
    for (const name of ['friends', 'near', 'party']) {
      await app(name);
      await press('4', '5');
      assert.equal(await page.locator('.ph-view:not([hidden]) :is([data-keycap],.fr-nav)').count(), 0);
      await shot(name);
    }
    await app('friends');
    await page.tap('.ph-view[data-app="friends"] [data-act="copy"]');
    await page.waitForTimeout(50);
    assert.deepEqual((await effects()).clips, ['CMINE']);
    await page.evaluate(() => openSelf());
    await press('5');
    assert.equal(await page.locator('.ph-view:not([hidden]) [data-keycap]').count(), 0);
    await page.tap('.ph-view[data-app="profile"] [data-act="copy"]');
    await page.waitForTimeout(50);
    assert.deepEqual(await effects(), { ...none, clips: ['CMINE'] });
    await shot('profile');
    await page.close();
    return;
  }
  // Friends: your own row is selected first, with Share invite link on 4.
  assert.equal(await cap('.fr-selected [data-act="invite-link"]'), '4');
  await shot('friends-share');
  await press('4');
  let fx = await effects();
  assert.deepEqual([fx.shares, fx.posts], [[], []]);
  assert.equal(fx.clips.length, 1);
  assert.match(fx.clips[0], /[?&]i=tok/);
  await press('4');
  fx = await effects();
  assert.deepEqual(fx.posts, []);
  assert.equal(fx.clips.length, 1);
  // Held Enter / NumpadEnter moving onto the Share button never shares.
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await page.focus('.fr-selected [data-act="invite-link"]');
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.evaluate(() => document.activeElement.blur());
    fx = await effects();
    assert.deepEqual([fx.clips, fx.shares, fx.posts], [[], [], []]);
  }
  // A fresh focused Enter is the ordinary native press.
  await page.focus('.fr-selected [data-act="invite-link"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(30);
  await page.evaluate(() => document.activeElement.blur());
  assert.equal((await effects()).clips.length, 1);
  // Remap: a key taken by a live binding loses the cap, the numpad twin still works.
  await page.evaluate(() => K.set('forward', 0, 'Digit4'));
  await sync();
  assert.equal(await cap('.fr-selected [data-act="invite-link"]'), 'Num 4');
  await press('4');
  assert.deepEqual((await effects()).clips, []);
  await press('Numpad4');
  assert.equal((await effects()).clips.length, 1);
  await page.evaluate(() => K.reset());
  // A modal or the tray takes the key; nothing is copied.
  await page.evaluate(() => modal(true));
  await press('4', '5');
  await page.evaluate(() => modal(false));
  assert.deepEqual(await effects(), none);
  // Moving to Your code never copies; 5 copies the code once.
  for (let i = 0; i < 30 && !(await page.locator('.fr-selected.fr-mine').count()); i++) await press(']');
  assert.deepEqual(await effects(), none);
  assert.equal(await cap('.fr-selected [data-act="copy"]'), '5');
  await shot('friends-copy');
  await press('5');
  assert.deepEqual(await effects(), { ...none, clips: ['CMINE'] });
  // Typing in the friend code field never copies or shares.
  await page.focus('.fr-add input');
  await page.keyboard.type('45');
  await page.keyboard.press('Escape');
  assert.deepEqual(await effects(), none);
  // Nearby: your own row, 4 shares.
  await app('near');
  assert.equal(await cap('.fr-selected [data-act="invite-link"]'), '4');
  await press('4');
  fx = await effects();
  assert.deepEqual([fx.clips.length, fx.shares, fx.posts], [1, [], []]);
  await shot('near-share');
  // Party HUD: ] opens Party, which never shares by itself; Share invite link is the selected row on 4.
  await page.evaluate(() => { held.close(); party.invites.clear(); party.members = [party.members[0]]; partyHud.draw(); });
  await sync();
  assert.equal(await page.isVisible('#party-hud .pt-inv'), true);
  await shot('hud', '#party-hud');
  await press(']');
  assert.equal(await page.evaluate(() => phone.app), 'party');
  assert.deepEqual(await effects(), none);
  assert.equal(await cap('.fr-selected [data-act="invite-link"]'), '4');
  await shot('party-share');
  await press('4');
  fx = await effects();
  assert.deepEqual([fx.clips.length, fx.shares, fx.posts], [1, [], []]);
  // Own profile: Copy code on 5; opening it copies nothing.
  await page.evaluate(() => openSelf());
  await sync();
  assert.deepEqual(await effects(), none);
  assert.equal(await cap('[data-act="copy"]'), '5');
  await shot('profile-copy');
  await page.keyboard.down('5');
  await page.keyboard.down('5');
  await page.keyboard.up('5');
  await page.waitForTimeout(30);
  assert.deepEqual(await effects(), { ...none, clips: ['CMINE'] });
  await page.close();
}

try {
  await check(1280, 900, 1);
  await check(412, 915, 2.625);
  await check(360, 740, 2);
  assert.deepEqual(errors, []);
  console.log('Share and copy shortcuts: real invite, Friends, Nearby, Party, Profile and HUD, desktop and two touch sizes passed');
} finally {
  await browser.close();
}
