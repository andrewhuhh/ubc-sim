// The phone's social apps and Courier with no assigned keys (src/ui/phone/keyconfirm.js, kit arm.js): the real
// Friends, Nearby, Party and Messages apps on the held Phone in the isolated Courier capture, with stand-in players.
// Block, Kick (Remove), Leave party, Cancel request, Unblock and Nearby's Ask to leave act on one click or tap (Cancel
// and Ask to leave keep their own second tap); a focused Enter or Space arms them and only a second fresh press after
// the kit's guard confirms; a held Enter, or one carried onto the button by a focus change, never acts; a redraw that
// changes the target or the order disarms, so nobody else is ever acted on. In a thread a held Enter moving across
// Block, the field and Send does nothing, and opening another thread clears the draft. Share invite link warms one
// POST, reuses its token, never opens the share sheet on desktop and copies nothing on open, typing, behind a modal or
// on a held Enter; touch taps copy the code and share. Courier: taps and clicks take, track and drop, a locked job is
// disabled and a held Enter moved onto a job never takes it.
// node tools/phonesocial-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const failures = [];

async function open(touch) {
  const page = await browser.newPage(touch ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 } : { viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => failures.push(err.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (route.request().method() !== 'GET' || origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world|chunks|tileload)\.js$/.test(pathname)) {
      failures.push(route.request().method() + ' ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=courier&arg=jobs');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  return page;
}

async function courierCase(touch) {
  const page = await open(touch);
  await page.evaluate(async () => {
    const { phone, courier, held } = window.__courier;
    const { bindings: K } = await import('/src/core/bindings.js');
    K.context(() => ({}));
    const actions = [];
    courier.take = (id) => {
      actions.push(id);
      courier.job = { ...courier.data.board.find((b) => b.id === id), state: 'taken', took: Date.now() };
      courier.emit();
    };
    courier.track = () => actions.push('track');
    courier.cancel = () => actions.push('drop');
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    Object.assign(window, { phone, actions });
  });
  const acted = () => page.evaluate(() => actions.splice(0));
  const rows = page.locator('[data-take]');
  const first = await rows.first().getAttribute('data-take');
  assert.equal(await rows.last().isDisabled(), true, 'courier: the locked job is disabled');
  if (touch) {
    await rows.first().tap();
    await page.tap('[data-track]');
    await page.tap('[data-cancel]');
    assert.deepEqual(await acted(), [first, 'track', 'drop'], 'courier touch: tapping a job, Track and Drop take, track and drop');
  } else {
    assert.equal(await rows.count(), 6, 'courier: six jobs on the board');
    await rows.last().click({ force: true });
    assert.deepEqual(await acted(), [], 'courier: a locked job takes nothing');
    for (const key of ['Enter', 'NumpadEnter']) {
      await page.keyboard.down(key);
      await rows.first().focus();
      for (let i = 0; i < 4; i++) await page.keyboard.down(key);
      await page.keyboard.up(key);
      assert.deepEqual(await acted(), [], 'courier: a held ' + key + ' moved onto a job never takes it');
      await rows.first().evaluate((b) => b.blur());
    }
    await page.locator('.cx-tabs [data-tab="active"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.cx-tabs .on').getAttribute('data-tab'), 'active', 'courier: a focused tab switches on native Enter');
    await page.locator('.cx-tabs [data-tab="jobs"]').click();
    await rows.first().click();
    await page.click('[data-track]');
    await page.click('[data-cancel]');
    assert.deepEqual(await acted(), [first, 'track', 'drop'], 'courier: clicking a job, Track and Drop take, track and drop');
  }
  await page.close();
}

async function social(touch) {
  const page = await open(touch);
  await page.evaluate(async () => {
    const { phone, held } = window.__courier;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const { friendsApp } = await import('/src/ui/phone/friends.js');
    const { nearApp } = await import('/src/ui/phone/near.js');
    const { people } = await import('/src/ui/phone/people.js');
    const { partyApp } = await import('/src/ui/phone/party.js');
    const { messagesApp } = await import('/src/ui/phone/messages.js');
    const { reportDialog } = await import('/src/ui/phone/reportpick.js');
    const { shareInvite, warm } = await import('/src/net/invite.js');
    const { account } = await import('/src/net/account.js');
    const noop = () => {};
    K.context(() => ({}));
    const clips = [], shares = [], posts = [], actions = [], chats = [];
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
    const invite = Object.assign(() => shareInvite({ toast: noop, room: null }), { warm });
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
      name: (code) => net.peers.get(code).name, conversation: async () => [],
      markRead: noop, act: async (act, code) => log(act, code), send: async (code) => { log('send', code); return {}; },
    };
    const visits = { offer: () => null, invite: async (c) => log('visit', c), ask: async (c) => log('ask', c), isGuest: (c) => c === 'C1', remove: async (c) => log('remove', c) };
    const common = { social, invite, me: () => ({ name: 'Jamie' }), toast: noop, profile: (c) => log('profile', c), message: (c) => log('message', c), visits };
    const party = {
      id: 'A', size: 3, ready: true, leading: true, lead: 'CMINE', members: [{ code: 'CMINE', name: 'Jamie', on: true }, { code: 'C2', name: 'Sam', on: true }, { code: 'C5', name: 'Jo', on: true }], call: new Map(),
      canInvite: false, invites: new Map(), listen, peerOf: () => null,
      has: (c) => party.members.some((m) => m.code === c), invite: (c) => log('invite', c), accept: (c) => log('yes', c), decline: (c) => log('no', c), kick: (c) => log('kick', c), leave: () => log('leave'),
    };
    const call = { on: false, join: noop, mute: noop, leave: noop };
    const list = { rows: new Map(), listen: (cb) => listen('list', cb), watch: noop };
    phone.addApp(nearApp({ ...common, mp: { net }, list, people: people({ net, list, social, me: () => ({ x: 0, z: 0 }) }) }));
    phone.addApp(friendsApp({ ...common, wave: { canWave: () => true, wave: (c) => log('wave', c) }, call: (c) => log('call', c), where: () => ({ room: 'ubc', x: 0, z: 0 }), marks: { pinned: () => false, toggle: (c) => log('pin', c) }, ping: (c) => log('ping', c) }));
    phone.addApp(partyApp({ ...common, party, net, call, player: { pos: { x: 0, z: 0 } }, look: noop, me: () => social.code }));
    phone.addApp(messagesApp({ social, safety: { show: (s) => s, reported: new Set(), mute: noop }, isOpen: () => phone.app === 'messages', toast: noop }));
    addEventListener('keydown', (e) => {
      if (opensChat(e, true)) chats.push(e.code);
      else if (e.target.matches?.('input, select, textarea') || !held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    Object.assign(window, { phone, held, social, party, peers, net, emit, clips, shares, posts, actions, chats, reportDialog });
  });
  const app = async (id) => { await page.evaluate((key) => window.phone.openApp(key), id); await page.waitForTimeout(50); };
  const acted = () => page.evaluate(() => actions.splice(0));
  const chats = () => page.evaluate(() => chats.splice(0));
  const effects = () => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 50)); return { clips: clips.splice(0), shares: shares.splice(0), posts: posts.splice(0), actions: actions.splice(0) }; });
  const none = { clips: [], shares: [], posts: [], actions: [] };
  const armedCount = () => page.locator('#phone button.armed[data-arm]').count();
  const ask = () => page.evaluate(() => document.querySelector('.ui-arm-context')?.textContent ?? null);
  const blur = () => page.evaluate(() => document.activeElement?.blur());
  const view = (app, sel) => '.ph-view[data-app="' + app + '"] ' + sel;

  // A destructive social button: one click (or tap) acts; Enter/Space arm and a fresh press confirms; held or carried Enter never acts.
  async function guarded(sel, effect, question, name) {
    const b = page.locator(sel);
    await b.scrollIntoViewIfNeeded();
    await b.click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), [effect], name + ': one click acts at once');
    assert.equal(await armedCount(), 0, name + ': a click never arms');
    for (const key of ['Enter', 'Space']) {
      await b.focus();
      await page.keyboard.press(key);
      assert.equal(await b.evaluate((el) => el.classList.contains('armed')), true, name + ': ' + key + ' arms');
      assert.equal(await b.textContent(), 'Click to confirm', name + ': ' + key + ' asks');
      assert.equal(await ask(), question, name + ': the ask names the player');
      assert.deepEqual(await acted(), [], name + ': the first ' + key + ' does not act');
      await page.keyboard.press(key);
      assert.deepEqual(await acted(), [], name + ': a second ' + key + ' inside the guard does not act');
      await page.waitForTimeout(400);
      await page.keyboard.press(key);
      await page.waitForTimeout(50);
      assert.deepEqual(await acted(), [effect], name + ': a fresh ' + key + ' confirms once');
      assert.equal(await armedCount(), 0, name + ': confirming disarms');
      await page.waitForTimeout(100);
    }
    await b.focus();
    for (let i = 0; i < 13; i++) await page.keyboard.down('Enter');
    await page.waitForTimeout(600);
    await page.keyboard.up('Enter');
    assert.deepEqual(await acted(), [], name + ': a held Enter never acts');
    await page.keyboard.press('Escape');
    assert.equal(await armedCount(), 0, name + ': Esc disarms');
    await blur();
    await page.keyboard.down('Enter');
    await b.focus();
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    assert.equal(await armedCount(), 0, name + ': a held Enter carried onto it never arms');
    assert.deepEqual(await acted(), [], name + ': a held Enter carried onto it never acts');
    assert.deepEqual(await chats(), ['Enter'], name + ': the held Enter opened chat once, from the page');
    await b.focus();
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    assert.deepEqual(await acted(), [effect], name + ': after a carried Enter, two fresh Enters confirm once');
    await blur();
  }

  // Arm by keyboard, let change() redraw the app, then a fresh press acts on nobody.
  async function drift(sel, change, name) {
    const b = page.locator(sel);
    await b.scrollIntoViewIfNeeded();
    await b.focus();
    await page.keyboard.press('Enter');
    assert.equal(await armedCount(), 1, name + ': armed');
    await page.evaluate(change);
    await page.waitForTimeout(100);
    assert.equal(await armedCount(), 0, name + ': the redraw disarms');
    await page.waitForTimeout(300);
    for (const key of ['Enter', 'Space']) await page.keyboard.press(key);
    await page.waitForTimeout(50);
    assert.deepEqual(await acted(), [], name + ': a fresh press after the redraw acts on nobody');
    await chats();
    await blur();
  }

  // Share invite link: opening Friends warms one token and copies nothing.
  await app('friends');
  const opened = await effects();
  assert.deepEqual([opened.clips, opened.shares, opened.actions], [[], [], []], 'invite: opening Friends copies and shares nothing');
  assert.deepEqual(opened.posts, ['POST /api/invite {}'], 'invite: opening Friends prepares the token once');
  const share = view('friends', '[data-act="invite-link"]');

  if (touch) {
    await page.tap(view('friends', '[data-act="copy"]'));
    assert.deepEqual(await effects(), { ...none, clips: ['CMINE'] }, 'touch: tapping Copy copies the friend code');
    await page.tap(share);
    let fx = await effects();
    assert.deepEqual([fx.clips, fx.posts, fx.shares.length], [[], [], 1], 'touch: Share invite link opens the share sheet with the warmed token');
    assert.match(fx.shares[0], /[?&]i=tok/);
    const unblock = view('friends', '[data-act="unblock"][data-code="C3"]');
    await page.locator(unblock).scrollIntoViewIfNeeded();
    await page.tap(unblock);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['unblock:C3'], 'touch: one tap unblocks');
    const cancel = view('friends', '[data-act="cancel"][data-code="C2"]');
    await page.tap(cancel);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), [], 'touch: the first tap on Requested only arms Cancel');
    await page.tap(cancel);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['cancel:C2'], 'touch: the second tap cancels the request');
    await app('near');
    const ncancel = view('near', '[data-act="cancel"][data-code="C2"]');
    await page.tap(ncancel);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), [], 'touch Nearby: the first tap on Requested only arms Cancel');
    await page.tap(ncancel);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['cancel:C2'], 'touch Nearby: the second tap cancels');
    const remove = view('near', '[data-act="remove"][data-code="C1"]');
    await page.tap(remove);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), [], 'touch Nearby: the first tap on Ask to leave only arms');
    await page.tap(remove);
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['remove:C1'], 'touch Nearby: the second tap asks the guest to leave');
    await app('party');
    await page.tap(view('party', '[data-act="kick"][data-code="C2"]'));
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['kick:C2'], 'touch Party: one tap removes the member');
    await page.tap(view('party', '[data-act="leave"]'));
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['leave'], 'touch Party: one tap leaves');
    await app('messages');
    await page.tap(view('messages', '.ms-threads [data-code="C5"]'));
    await page.waitForTimeout(100);
    await page.tap(view('messages', '.ms-head [data-act="block"]'));
    await page.waitForTimeout(100);
    assert.deepEqual(await acted(), ['block:C5'], 'touch Messages: one tap blocks');
    assert.equal(await armedCount(), 0, 'touch: no tap left anything armed');
    await page.close();
    return;
  }

  // Desktop invite: a click copies the link without the share sheet; the second reuses the token.
  await page.click(share);
  let fx = await effects();
  assert.deepEqual([fx.shares, fx.posts, fx.clips.length], [[], [], 1], 'invite: Share copies the link once, no share sheet, no new POST');
  assert.match(fx.clips[0], /[?&]i=tok/);
  await page.click(share);
  fx = await effects();
  assert.deepEqual([fx.shares, fx.posts, fx.clips.length], [[], [], 1], 'invite: a second share reuses the token');
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await page.focus(share);
    for (let i = 0; i < 4; i++) await page.keyboard.down(key);
    await page.keyboard.up(key);
    await blur();
    fx = await effects();
    assert.deepEqual([fx.clips, fx.shares, fx.posts], [[], [], []], 'invite: a held ' + key + ' moved onto Share copies nothing');
  }
  await chats();
  await page.focus(share);
  await page.keyboard.press('Enter');
  await blur();
  assert.equal((await effects()).clips.length, 1, 'invite: a fresh focused Enter copies once');
  const box = await page.locator(share).boundingBox();
  const modal = await page.evaluateHandle(() => ({ done: reportDialog('Nobody') }));
  await page.waitForSelector('.rp-dialog');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector('.rp-dialog', { state: 'detached' });
  assert.equal(await page.evaluate(() => phone.app), 'friends', 'invite: the click behind the modal only closed it');
  await modal.dispose();
  assert.deepEqual(await effects(), none, 'invite: a click on Share behind a modal copies nothing');
  await page.focus(view('friends', '.fr-add input'));
  await page.keyboard.type('45');
  await page.keyboard.press('Escape');
  assert.deepEqual(await effects(), none, 'invite: typing in the code field and Esc copy and send nothing');
  await page.focus(view('friends', '.fr-add input'));
  await page.keyboard.press('Control+A');
  await page.keyboard.type('ABC123');
  await page.keyboard.press('Enter');
  assert.deepEqual(await effects(), { ...none, actions: ['add:ABC123'] }, 'Friends: Enter in the code field adds once');
  assert.deepEqual(await chats(), [], 'Friends: Enter in the code field never opens chat');
  await blur();

  // Friends: Unblock and Cancel request.
  await guarded(view('friends', '[data-act="unblock"][data-code="C3"]'), 'unblock:C3', 'Unblock Nic?', 'Friends Unblock');
  await guarded(view('friends', '[data-act="cancel"][data-code="C2"]'), 'cancel:C2', 'Cancel request to Sam?', 'Friends Cancel');
  await drift(view('friends', '[data-act="unblock"][data-code="C3"]'), () => { social.blocked.unshift(peers[6]); emit('friends'); }, 'Friends Unblock, list order changed');
  await drift(view('friends', '[data-act="cancel"][data-code="C2"]'), () => { social.outgoing = [peers[7]]; emit('friends'); }, 'Friends Cancel, request withdrawn');
  assert.equal(await page.locator(view('friends', '[data-act="cancel"][data-code="C2"]')).count(), 0);
  await page.evaluate(() => { social.outgoing = [peers[2]]; social.blocked = [peers[3]]; emit('friends'); });

  // Nearby: Cancel request; Ask to leave keeps its own second press, and its guest's identity.
  await app('near');
  assert.deepEqual(await effects(), none, 'invite: Nearby reuses the warmed token');
  await page.click(view('near', '[data-act="invite-link"]'));
  fx = await effects();
  assert.deepEqual([fx.clips.length, fx.shares, fx.posts], [1, [], []], 'invite: Nearby Share copies once');
  await guarded(view('near', '[data-act="cancel"][data-code="C2"]'), 'cancel:C2', 'Cancel request to Sam?', 'Nearby Cancel');
  await drift(view('near', '[data-act="cancel"][data-code="C2"]'), () => { peers[2].state.x = 900; emit('list'); }, 'Nearby Cancel, order changed');
  await page.evaluate(() => { peers[2].state.x = 2; emit('list'); });
  const remove = view('near', '[data-act="remove"][data-code="C1"]');
  await page.click(remove);
  await page.waitForTimeout(50);
  assert.deepEqual(await acted(), [], 'Nearby Ask to leave: the first click only arms');
  await page.click(remove);
  await page.waitForTimeout(50);
  assert.deepEqual(await acted(), ['remove:C1'], 'Nearby Ask to leave: the second click asks once');
  await page.click(remove);
  await page.evaluate(() => { net.peers.set('C1', { ...peers[1] }); emit('list'); });
  await page.waitForTimeout(50);
  await page.click(remove);
  await page.waitForTimeout(50);
  assert.deepEqual(await acted(), [], 'Nearby Ask to leave: a guest who left and came back is never removed by the old arm');
  await page.mouse.move(0, 0);
  await page.waitForFunction((sel) => document.querySelector(sel)?.textContent === 'Ask to leave', remove, { timeout: 5000 });
  await blur();
  await page.keyboard.down('Enter');
  await page.focus(remove);
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.deepEqual(await acted(), [], 'Nearby Ask to leave: a held Enter carried onto it never acts');
  await chats();
  let presses = 0;
  for (; presses < 8 && !(await page.evaluate(() => actions.length)); presses++) {
    await page.focus(remove);
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
  }
  assert.deepEqual(await acted(), ['remove:C1'], 'Nearby Ask to leave: fresh Enters ask once');
  assert.ok(presses >= 2, 'Nearby Ask to leave: one Enter never asks');
  await blur();

  // Party: Kick (Remove) and Leave; a reorder or the member leaving disarms Kick.
  await app('party');
  await page.click(view('party', '[data-act="invite-link"]'));
  fx = await effects();
  assert.deepEqual([fx.clips.length, fx.shares, fx.posts], [1, [], []], 'invite: Party Share copies once');
  await guarded(view('party', '[data-act="kick"][data-code="C2"]'), 'kick:C2', 'Remove Sam?', 'Party Kick');
  await guarded(view('party', '[data-act="leave"]'), 'leave', 'Leave party?', 'Party Leave');
  await drift(view('party', '[data-act="kick"][data-code="C2"]'), () => { party.members.reverse(); phone.apps.get('party').draw(); }, 'Party Kick, members reordered');
  await drift(view('party', '[data-act="kick"][data-code="C2"]'), () => { party.members = party.members.filter((m) => m.code !== 'C2'); phone.apps.get('party').draw(); }, 'Party Kick, the member left');

  // Messages: Block in a thread, a held Enter through the thread, another thread clears the draft.
  await app('messages');
  await page.click(view('messages', '.ms-threads [data-code="C13"]'));
  await page.waitForTimeout(100);
  await blur();
  const block = view('messages', '.ms-head [data-act="block"]');
  await guarded(block, 'block:C13', 'Block Tom?', 'Messages Block');
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    for (const target of ['[data-act="block"]', '.ms-form input', '.ms-form button']) {
      await page.focus(view('messages', '.ms-thread ' + target));
      await page.keyboard.down(key);
    }
    await page.keyboard.up(key);
    await blur();
    assert.deepEqual(await acted(), [], 'Messages: a held ' + key + ' across Block, the field and Send sends and blocks nothing');
    assert.deepEqual(await chats(), [key], 'Messages: the held ' + key + ' opened chat once, from the page');
  }
  await page.fill(view('messages', '.ms-form input'), 'secret');
  await blur();
  await page.keyboard.down('Enter');
  for (const target of ['[data-act="block"]', '.ms-form button']) {
    await page.focus(view('messages', '.ms-thread ' + target));
    for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  await blur();
  assert.deepEqual(await acted(), [], 'Messages: a held Enter carried onto Send with a draft sends nothing');
  await chats();
  await page.focus(block);
  await page.keyboard.press('Enter');
  assert.equal(await ask(), 'Block Tom?', 'Messages: Block armed for this thread');
  await page.evaluate(() => phone.apps.get('messages').open('C5'));
  await page.waitForTimeout(100);
  assert.equal(await armedCount(), 0, 'Messages: another thread opening disarms Block');
  assert.equal(await page.inputValue(view('messages', '.ms-form input')), '', 'Messages: another thread clears the draft');
  await page.focus(block);
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  assert.deepEqual(await acted(), [], 'Messages: a fresh Enter after the switch only arms');
  assert.equal(await ask(), 'Block Jo?', 'Messages: the new arm names the new thread');
  await page.keyboard.press('Escape');
  await page.fill(view('messages', '.ms-form input'), 'hi');
  await page.click('.ph-up');
  await page.click(view('messages', '.ms-threads [data-code="C13"]'));
  await page.waitForTimeout(100);
  assert.equal(await page.inputValue(view('messages', '.ms-form input')), '', 'Messages: going back and opening another thread clears the draft');
  assert.deepEqual(await acted(), [], 'Messages: nothing sent or blocked');
  await page.close();
}

await courierCase(false);
await courierCase(true);
await social(false);
await social(true);
await browser.close();
assert.deepEqual(failures, [], 'page errors or blocked requests');
console.log('phonesocial: ok (Friends, Nearby, Party, Messages destructive buttons: click and tap act, fresh Enter/Space arm then confirm, held and carried Enter never act, redraws disarm; thread held Enter and draft; invite link; Courier taps and clicks)');
