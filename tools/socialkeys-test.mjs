import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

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
    const common = { social, invite: () => log('share'), me: () => ({ name: 'Jamie' }), toast: noop, profile: (c) => log('profile', c), message: (c) => log('message', c), visits };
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
    const partyHud = new PartyHud({ party, call, chat: { command: noop }, me: () => social.code, root: hud.firstChild, talking: () => false, share: () => log('share'),
      open: () => { phone.openApp('party'); held.open('phone'); phone.root.classList.add('held-in'); }, free: () => !held.active && !phone.ctx.shortcutBusy() });
    partyHud.draw();
    const list = { rows: new Map(), listen: (cb) => listen('list', cb), watch: noop };
    phone.addApp(nearApp({ ...common, mp: { net }, list, people: people({ net, list, social, me: () => ({ x: 0, z: 0 }) }) }));
    phone.addApp(friendsApp({ ...common, wave: { canWave: () => true, wave: (c) => log('wave', c) }, call: (c) => log('call', c), where: () => ({ room: 'ubc', x: 0, z: 0 }), marks: { pinned: () => false, toggle: (c) => log('pin', c) }, ping: (c) => log('ping', c) }));
    const crew = { refresh: async () => {}, list: () => [peers[0]] };
    phone.addApp(partyApp({ ...common, party, net, call, crew, player: { pos: { x: 0, z: 0 } }, look: noop, me: () => social.code }));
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
    Object.assign(window, { phone, held, partyHud, K, social, visits, actions, party, peers, net, emit, table, sync, modal: (on) => (on ? pushEsc : popEsc)(noop) });
  });
  const sync = () => page.evaluate(() => sync());
  const app = async (id) => { await page.evaluate((key) => phone.openApp(key), id); await sync(); };
  const press = async (...keys) => { for (const k of keys) { await page.keyboard.press(k); await sync(); } };
  const expect = async (...expected) => assert.deepEqual(await page.evaluate(() => actions.splice(0)), expected);
  const cap = async (selector) => page.locator('.ph-view:not([hidden]) ' + selector).evaluate((el) => getComputedStyle(el, '::before').display === 'none' ? null : el.dataset.keycap || null);
  const shot = async (name, target = '.ph-device') => {
    if (process.env.SHOTS) await page.locator(target).screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png` });
  };
  await app('friends');
  if (touch) {
    for (const name of ['friends', 'near', 'party', 'messages']) {
      await app(name);
      await press(']', '1', '9');
      assert.equal(await page.locator('.ph-view:not([hidden]) :is([data-keycap],kbd,.fr-nav)').count(), 0);
      await shot(name);
    }
    await press('Tab');
    assert.equal(await page.evaluate(() => phone.app), 'near');
    await page.tap('[data-app="near"] button[data-act="cancel"]');
    await expect();
    await page.tap('[data-app="near"] button[data-act="cancel"]');
    await expect('cancel:C2');
    await press('n', ']');
    assert.equal(await page.evaluate(() => held.active), null);
    await page.tap('#party-hud .pt-row.me');
    assert.equal(await page.evaluate(() => phone.app), 'party');
    await expect();
    await page.close();
    return;
  }
  await press('1', ']', '1', '3', '7', ']');
  await expect('profile', 'profile:C1', 'accept:C1', 'decline:C1');
  await shot('friends');
  await press('1', '2', '3', '4', '5', '6', 'g');
  await expect('profile:C0', 'message:C0', 'wave:C0', 'visit:C0', 'call:C0', 'ping:C0', 'pin:C0');
  await page.evaluate(() => { visits.offer = () => 'ask'; emit('friends'); });
  await press('4');
  await expect('ask:C0');
  await page.evaluate(() => { visits.offer = (code) => code === 'C0' ? 'invite' : null; emit('friends'); });
  await page.evaluate(() => { social.online.set('C4', { room: 'other' }); emit('friends'); });
  await press('1');
  await expect('profile:C0');
  await page.evaluate(() => { K.set('weapon2', 0, 'BracketLeft'); K.set('forward', 0, 'Digit4'); });
  assert.equal(await cap('[data-phone-key][data-act="message"]'), '[');
  assert.equal(await cap('[data-phone-key][data-act="visit"]'), 'Num 4');
  await press('2', '4', '[', 'Numpad4', 'Enter', 't', '/');
  await expect('message:C0', 'visit:C0', 'chat', 'chat', 'chat');
  await page.evaluate(() => { K.reset(); modal(true); sync(); });
  assert.equal(await cap('[data-phone-key][data-act="message"]'), null);
  await page.focus('.fr-selected [data-act="message"]');
  await press('Enter');
  await expect();
  await page.evaluate(() => document.activeElement.blur());
  await press('2', 'g');
  await page.evaluate(() => { modal(false); window.busy = true; });
  await press('2');
  await page.evaluate(() => { window.busy = false; phone.openTray(true); });
  await sync();
  await page.focus('.fr-selected [data-act="message"]');
  await press('Enter', '2', 'Escape');
  await page.evaluate(() => Promise.all(phone.tray.getAnimations().map((a) => a.finished)));
  await page.focus('.ph-up');
  await press('2', 'g');
  await page.evaluate(async () => { document.activeElement.blur(); await table(true); sync(); });
  assert.equal(await cap('[data-phone-key][data-act="pin"]'), null);
  await press('g', '2');
  await expect('raise');
  await page.evaluate(() => table(false));
  await page.evaluate(() => Promise.all(phone.device.getAnimations().map((a) => a.finished)));
  await sync();
  assert.equal(await cap('[data-phone-key][data-act="pin"]'), 'G');
  await page.evaluate(() => { K.set('weapon2', 0, null); K.set('weapon2', 1, null); });
  assert.equal(await cap('[data-phone-key][data-act="message"]'), null);
  await press('2');
  await page.evaluate(() => { K.set('weapon2', 0, 'MouseBack'); });
  assert.equal(await cap('[data-phone-key][data-act="message"]'), 'Mouse 4');
  await press('2');
  await page.evaluate(() => K.reset());
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Digit2', isComposing: true })));
  await press('Shift+2', 'Control+2', '2', ']', ']', '1');
  await expect('message:C0');
  await page.keyboard.type('ABC123');
  await shot('code');
  await press('Enter', 'Escape');
  await expect('add:ABC123');
  await press(']', '8');
  await shot('undo');
  await expect();
  await page.waitForTimeout(400);
  await press('8', ']', '9');
  await expect('cancel:C2');
  await page.waitForTimeout(400);
  await press('9');
  await expect('unblock:C3');
  await app('near');
  await press(']', ']', ']');
  await shot('near');
  await page.keyboard.down('9');
  await page.evaluate(() => { peers[1].state.x = 3; emit('list'); });
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  await expect();
  await press('9');
  await expect('remove:C1');
  await press('9');
  await page.evaluate(() => { net.peers.set('C1', { ...peers[1] }); emit('list'); });
  await press('9');
  await expect();
  await page.evaluate(() => { social.incoming = []; social.blocked.push(peers[1]); emit('friends'); });
  await press('3', '9', '2');
  await expect();
  await app('messages');
  await press('[');
  await shot('messages');
  await page.evaluate(() => { social.threads.reverse(); emit('threads'); });
  await press('1');
  await expect();
  await page.evaluate(() => { phone.body.scrollTop = 0; });
  await press('1');
  await expect('open:C13');
  await press('7', '9');
  await expect();
  await press('Escape');
  await shot('thread');
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    for (const target of ['[data-act="block"]', '.ms-form input', '.ms-form button']) {
      await page.focus('.ms-thread ' + target);
      await page.keyboard.down(key);
    }
    await page.keyboard.up(key);
    await page.evaluate(() => document.activeElement.blur());
    await expect('chat');
  }
  await press('7');
  await page.waitForSelector('.rp-dialog');
  await press('9', 'Escape');
  await page.waitForSelector('.rp-dialog', { state: 'detached' });
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.down('9');
  await page.waitForTimeout(400);
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  await expect();
  await press('9');
  await expect('block:C13');
  await press('9');
  await page.evaluate(() => phone.apps.get('messages').open('C5'));
  assert.equal(await page.inputValue('.ms-form input'), '');
  await press('Escape', '9');
  await expect('open:C5');
  await press('Escape');
  await press('Escape', 'n');
  await shot('hud', '#party-hud');
  await page.evaluate(() => { K.set('forward', 0, 'BracketRight'); sync(); });
  assert.equal(await page.isVisible('#party-hud kbd'), false);
  await press(']');
  await page.evaluate(() => { K.reset(); modal(true); });
  await press(']');
  assert.equal(await page.evaluate(() => held.active), null);
  await page.evaluate(() => modal(false));
  await press(']');
  await expect();
  assert.equal(await page.evaluate(() => phone.app), 'party');
  await shot('party');
  await press(']', '3', '7', ']', '3', '3');
  await expect('yes:C4', 'no:C4', 'invite:C0');
  await press('[', '2', '3', '3', '7');
  await expect('join', 'mute', 'mute', 'hang');
  await page.evaluate(() => { party.members.push(peers[2], peers[4]); phone.apps.get('party').draw(); });
  await press(']', '9');
  await page.evaluate(() => { party.members.reverse(); phone.apps.get('party').draw(); });
  await page.waitForTimeout(400);
  await press('9');
  await expect('kick:C2');
  await page.evaluate(() => { party.members = [peers[4]]; phone.apps.get('party').draw(); });
  await press('9');
  await expect();
  await page.evaluate(() => { party.leading = false; visits.hosting = true; });
  await app('party');
  await press(']', '2', '2');
  await expect('visit:C0');
  await press(']');
  await page.evaluate(() => { party.invites.get('C4').at = -Infinity; });
  await press('3', '7');
  await expect();
  await press('[', '9');
  await page.waitForTimeout(400);
  await press('9');
  await expect('leave');
  await page.close();
}

try {
  await check(1280, 900, 1);
  await check(412, 915, 2.625);
  await check(360, 740, 2);
  assert.deepEqual(errors, []);
  console.log('Social shortcuts: isolated Held + Phone, Party HUD, desktop and two touch sizes passed');
} finally {
  await browser.close();
}
