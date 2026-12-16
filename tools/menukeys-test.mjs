// Settings, Controls and the Tips guide keys in isolation (tools/capture.html ui=controls and ui=guide, no world): the
// tab and About keys, the rebinding slot selection and its native Enter, the conflict prompt's choices, no shortcut
// while a key is being bound, remaps and unbinding, fields, modifiers, repeats, Esc order, a hidden phone, no binding
// read before the play context, and no keycaps on touch.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];

async function open(url, touch) {
  const page = await browser.newPage(touch ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world)\.js$/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?' + url);
  await page.waitForFunction(() => window.capture);
  return page;
}

async function preOpen(page) {
  const found = await page.evaluate(async () => {
    const { bindings: K } = await import('/src/core/bindings.js');
    const { ControlsPanel } = await import('/src/ui/controls.js');
    const { settingsApp } = await import('/src/ui/phone/settings.js');
    const doc = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
    const el = doc.querySelector('#phone > [data-app="settings"]');
    document.body.append(el);
    const body = document.body.dataset.phoneKeys;
    delete document.body.dataset.phoneKeys;
    K.context(() => { throw new Error('Binding context not ready'); });
    try {
      new ControlsPanel(el.querySelector('#keybinds'));
      settingsApp({ sync() {} }).render(el, { shown: () => false, openApp() {} });
      return [...el.querySelectorAll('[data-shortcut]')].map((b) => b.dataset.keycap ?? null);
    } finally {
      K.context(() => ({}));
      if (body) document.body.dataset.phoneKeys = body;
      el.remove();
    }
  });
  assert.ok(found.length >= 7);
  assert.ok(found.every((cap) => cap === null));
}

async function controls() {
  const page = await open('ui=controls', false);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, held } = window.__controls;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const world = [], opened = [];
    const noop = () => {};
    phone.addApp({ id: 'about', name: 'About', render() {}, onOpen: () => opened.push('about') });
    K.context(() => ({}));
    Object.assign(window, { phone, held, K, world, opened, modal: (on) => (on ? pushEsc : popEsc)(noop) });
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    addEventListener('keydown', (e) => world.push(e.code));
  });
  await preOpen(page);
  const press = (key) => page.keyboard.press(key);
  const tab = () => page.evaluate(() => document.querySelector('.ph-seg .on').dataset.tab);
  const passed = () => page.evaluate(() => world.splice(0));
  const caps = () => page.evaluate(() => {
    phone.syncShortcuts(held.esc);
    return [...document.querySelectorAll('[data-phone-key]')].filter((b) => b.dataset.keycap && b.checkVisibility() && getComputedStyle(b, '::before').display !== 'none').map((b) => b.dataset.keycap);
  });
  const focused = () => page.evaluate(() => document.activeElement.matches('.kb-slot') ? document.activeElement.dataset.id + ':' + document.activeElement.dataset.slot : document.activeElement.tagName);
  const settle = () => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const enterHint = () => page.evaluate(() => getComputedStyle(document.querySelector('.kb-nav span')).visibility);

  assert.deepEqual(await caps(), ['1', '2', '3', '4', '5', '9', '[', ']']);
  assert.equal(await page.locator('#btn-feedback [data-act]').textContent(), 'F8');
  for (const [key, id] of [['2', 'display'], ['3', 'world'], ['4', 'online'], ['Numpad1', 'controls']]) {
    await press(key);
    assert.equal(await tab(), id);
  }
  assert.deepEqual(await passed(), []);
  await page.keyboard.down('2');
  await page.keyboard.down('2');
  await page.keyboard.up('2');
  assert.equal(await tab(), 'display');
  await press('1');
  for (const key of ['Shift+2', 'Control+3', 'Alt+4']) await press(key);
  assert.equal(await tab(), 'controls');
  await page.evaluate(() => {
    const e = new KeyboardEvent('keydown', { code: 'Digit2', key: '2', isComposing: true, bubbles: true });
    document.body.dispatchEvent(e);
  });
  assert.equal(await tab(), 'controls');
  await passed();

  await press('BracketRight');
  assert.equal(await focused(), 'interact:0');
  assert.equal(await enterHint(), 'visible');
  assert.deepEqual(await caps(), ['1', '2', '3', '4', '5', '9', '[', ']']);
  await press('BracketRight');
  await press('BracketRight');
  await press('BracketLeft');
  assert.equal(await focused(), 'interact:1');
  await page.keyboard.down('BracketRight');
  await page.keyboard.down('BracketRight');
  await page.keyboard.up('BracketRight');
  assert.equal(await focused(), 'chat:0');
  await press('BracketLeft');
  await press('BracketLeft');
  assert.equal(await focused(), 'interact:0');
  await passed();

  await page.keyboard.down('Enter');
  assert.equal(await page.locator('.kb-slot.on').textContent(), 'Press a key');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await page.locator('.kb-slot.on').textContent(), 'Press a key');
  assert.deepEqual(await page.evaluate(() => K.keys('interact')), ['KeyE', null]);
  assert.deepEqual(await caps(), []);
  await press('3');
  await settle();
  assert.equal(await tab(), 'controls');
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 1);
  assert.match(await page.locator('.kb-dim:not([hidden]) .ui-pop p').textContent(), /^3 is used by Choice 3/);
  assert.deepEqual(await page.locator('.kb-dim:not([hidden]) button').evaluateAll((list) => list.map((b) => b.dataset.keycap ?? null)), ['1', '2', 'Esc']);
  await press('3');
  await press('Shift+1');
  assert.deepEqual(await page.evaluate(() => K.keys('interact')), ['KeyE', null]);
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 1);
  await page.keyboard.down('1');
  await page.keyboard.down('1');
  await page.keyboard.up('1');
  assert.deepEqual(await page.evaluate(() => [K.keys('interact'), K.keys('weapon3')]), [['Digit3', null], ['KeyE', 'Numpad3']]);
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 0);
  assert.equal(await tab(), 'controls');
  await page.evaluate(() => K.reset());
  assert.equal(await focused(), 'interact:0');
  await press('Enter');
  await press('3');
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 1);
  await press('Escape');
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 0);
  assert.equal(await focused(), 'interact:0');
  assert.equal(await page.evaluate(() => phone.screen), 'app');
  await press('Enter');
  await press('BracketRight');
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 0);
  assert.deepEqual(await page.evaluate(() => K.keys('interact')), ['BracketRight', null]);
  assert.equal(await focused(), 'interact:0');
  await press('Enter');
  await press('j');
  await settle();
  assert.deepEqual(await page.locator('.kb-dim:not([hidden]) button').evaluateAll((list) => list.map((b) => b.dataset.keycap ?? null)), ['1', '2', 'Esc']);
  await press('j');
  await press('2');
  assert.deepEqual(await page.evaluate(() => [K.keys('interact'), K.keys('handbook')]), [['KeyJ', null], ['KeyJ', null]]);
  await press('Enter');
  await press('1');
  await settle();
  assert.deepEqual(await page.locator('.kb-dim:not([hidden]) button').evaluateAll((list) => list.map((b) => b.dataset.keycap ?? null)), ['Num 1', '2', 'Esc']);
  await press('Numpad1');
  assert.deepEqual(await page.evaluate(() => [K.keys('interact'), K.keys('weapon1')]), [['Digit1', null], ['KeyJ', 'Numpad1']]);
  await press('Enter');
  await press('Meta');
  await settle();
  assert.deepEqual(await page.locator('.kb-dim:not([hidden]) button').evaluateAll((list) => list.map((b) => b.dataset.keycap ?? null)), ['Esc']);
  await press('1');
  assert.equal(await page.locator('.kb-dim:not([hidden])').count(), 1);
  await press('Escape');
  await passed();

  await page.evaluate(() => K.reset());
  assert.equal(await focused(), 'interact:0');
  await press('Numpad3');
  assert.equal(await tab(), 'world');
  assert.equal(await page.locator('#btn-map kbd').textContent(), 'M');
  assert.equal(await page.locator('#opt-fun ~ kbd, label:has(#opt-fun) kbd').textContent(), 'Z');
  await page.evaluate(() => { K.set('map', 0, 'KeyP'); K.set('fun', 0, null); K.set('weapon2', 0, 'Digit7'); K.set('weapon2', 1, null); K.set('weapon3', 0, null); K.set('weapon3', 1, null); });
  assert.equal(await page.locator('#btn-map kbd').textContent(), 'P');
  assert.equal(await page.locator('label:has(#opt-fun) kbd').isVisible(), false);
  assert.deepEqual(await caps(), ['1', '7', '4', '5', '9']);
  await press('3');
  assert.equal(await tab(), 'world');
  await press('7');
  assert.equal(await tab(), 'display');
  await page.locator('#opt-graphics').focus();
  assert.deepEqual(await caps(), []);
  await press('1');
  assert.equal(await tab(), 'display');
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => modal(true));
  assert.deepEqual(await caps(), []);
  await press('1');
  assert.equal(await tab(), 'display');
  await page.evaluate(() => modal(false));
  await page.evaluate(() => K.reset());
  await press('1');
  assert.equal(await tab(), 'controls');
  await press('5');
  assert.deepEqual(await page.evaluate(() => [phone.app, opened.splice(0)]), ['about', ['about']]);
  await press('Escape');
  assert.notEqual(await page.evaluate(() => phone.app), 'about');
  await page.evaluate(() => phone.openApp('settings'));
  assert.equal(await tab(), 'controls');
  await page.evaluate(() => document.getElementById('phone').classList.remove('held-in'));
  await page.evaluate(() => new Promise((done) => setTimeout(done, 600)));
  await press('2');
  assert.equal(await tab(), 'controls');
  await page.evaluate(() => document.getElementById('phone').classList.add('held-in'));
  await page.evaluate(() => new Promise((done) => setTimeout(done, 600)));
  await press('2');
  assert.equal(await tab(), 'display');
  await press('Escape');
  assert.equal(await page.evaluate(() => phone.screen), 'home');
  assert.deepEqual(await passed(), ['Digit3', 'Digit1', 'Digit1', 'Digit2']);
  await page.close();
}

async function touch() {
  for (const size of [[360, 740], [412, 915]]) {
    const page = await open('ui=controls', true);
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
    assert.equal(await page.locator('[data-keycap], [data-shortcut], .kb-nav').count(), 0);
    assert.equal(await page.locator('.set-key:visible, .ph-feedback kbd:visible').count(), 0);
    await page.tap('[data-tab="world"]');
    assert.equal(await page.locator('[data-pane="world"]').isVisible(), true);
    await page.keyboard.press('1');
    assert.equal(await page.locator('[data-pane="world"]').isVisible(), true);
    await page.close();
  }
}

async function guide(touchOn) {
  const page = await open('ui=guide', touchOn);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  assert.equal(await page.locator('.tg-keys').count(), touchOn ? 0 : 1);
  if (!touchOn) {
    assert.deepEqual(await page.locator('.tg-keys kbd').allTextContents(), ['Tab', 'Enter']);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.closest('.tg-group') === document.querySelector('.tg-group') && document.activeElement.tagName), 'SUMMARY');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.tg-group').first().getAttribute('open'), '');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.tg-detail').count(), 1);
  }
  await page.close();
}


async function resets() {
  const page = await open('ui=controls&tab=world', false);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, held } = window.__controls;
    const { bindings: K } = await import('/src/core/bindings.js');
    const reset = [];
    K.context(() => ({}));
    document.getElementById('btn-reset-tips').addEventListener('click', () => reset.push('tips'));
    Object.assign(window, { phone, held, K, reset });
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  });
  const press = (key) => page.keyboard.press(key);
  const wait = (ms) => page.evaluate((t) => new Promise((done) => setTimeout(done, t)), ms);
  const resets = () => page.evaluate(() => reset.splice(0));
  const sync = () => page.evaluate(() => phone.syncShortcuts(held.esc));
  const tips = page.locator('#btn-reset-tips');
  const armedText = () => page.evaluate(() => [document.querySelector('button.armed')?.textContent ?? null, document.querySelector('.ui-arm-context:not([hidden])')?.textContent ?? null]);
  await sync();
  assert.equal(await tips.getAttribute('data-keycap'), '9');
  assert.equal(await page.locator('label:has(#opt-fun) kbd').isVisible(), true);
  await page.evaluate(() => { K.context(() => ({ gear: true })); phone.apps.get('settings').shortcutRoot(); });
  assert.equal(await page.locator('label:has(#opt-fun) kbd').isVisible(), false);
  await page.evaluate(() => { K.context(() => ({ table: true })); phone.apps.get('settings').shortcutRoot(); });
  assert.equal(await page.locator('label:has(#opt-fun) kbd').isVisible(), false);
  await page.evaluate(() => { K.context(() => ({})); phone.apps.get('settings').shortcutRoot(); });
  assert.equal(await page.locator('label:has(#opt-fun) kbd').isVisible(), true);

  await tips.click();
  assert.deepEqual(await resets(), ['tips']);
  assert.deepEqual(await armedText(), [null, null]);
  await page.keyboard.down('9');
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  assert.deepEqual(await armedText(), ['Click to confirm', 'Reset tips?']);
  assert.deepEqual(await resets(), []);
  await press('9');
  assert.deepEqual(await resets(), []);
  await press('1');
  assert.equal(await page.locator('[data-pane="world"]').isVisible(), true);
  await wait(400);
  await press('9');
  assert.deepEqual(await resets(), ['tips']);
  assert.deepEqual(await armedText(), [null, null]);
  await tips.click();
  assert.deepEqual(await resets(), ['tips']);

  await press('9');
  await press('Escape');
  assert.deepEqual(await armedText(), [null, null]);
  assert.equal(await page.evaluate(() => phone.screen), 'app');
  await press('9');
  await page.click('[data-tab="online"]');
  assert.deepEqual(await armedText(), [null, null]);
  await page.click('[data-tab="world"]');
  await press('9');
  await page.evaluate(() => phone.leave());
  assert.deepEqual(await armedText(), [null, null]);
  await page.evaluate(() => phone.openApp('settings'));
  await page.click('[data-tab="world"]');
  await sync();
  await tips.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.deepEqual(await armedText(), ['Click to confirm', 'Reset tips?']);
  assert.deepEqual(await resets(), []);
  await wait(400);
  await press('Enter');
  assert.deepEqual(await resets(), ['tips']);
  await page.evaluate(() => document.activeElement.blur());
  await page.mouse.click(5, 5);
  await tips.click();
  assert.deepEqual(await resets(), ['tips']);

  await page.click('[data-tab="controls"]');
  await sync();
  const all = page.locator('#keybinds [data-reset]');
  await page.evaluate(() => K.set('map', 0, 'KeyP'));
  await press('9');
  assert.deepEqual(await armedText(), [null, null]);
  await all.scrollIntoViewIfNeeded();
  await press('9');
  assert.deepEqual(await armedText(), ['Click to confirm', 'Reset keys to defaults?']);
  assert.deepEqual(await page.evaluate(() => K.keys('map')[0]), 'KeyP');
  await wait(400);
  await press('9');
  assert.deepEqual(await page.evaluate(() => K.keys('map')[0]), 'KeyM');
  await page.evaluate(() => K.set('map', 0, 'KeyP'));
  await all.click();
  assert.deepEqual(await page.evaluate(() => K.keys('map')[0]), 'KeyM');
  await page.evaluate(() => K.set('map', 0, 'KeyP'));
  await press('9');
  await page.locator('.kb-slot[data-id="north"][data-slot="0"]').click();
  assert.deepEqual(await armedText(), [null, null]);
  await press('9');
  assert.deepEqual(await page.evaluate(() => [K.keys('north')[0], K.keys('map')[0]]), ['Digit9', 'KeyP']);
  await press('Escape');
  await page.evaluate(() => K.reset());
  await page.close();

  const touch = await open('ui=controls&tab=world', true);
  await touch.evaluate(() => {
    window.reset = [];
    document.getElementById('btn-reset-tips').addEventListener('click', () => window.reset.push('tips'));
  });
  assert.equal(await touch.locator('#btn-reset-tips').getAttribute('data-keycap'), null);
  await touch.tap('#btn-reset-tips');
  assert.deepEqual(await touch.evaluate(() => window.reset), ['tips']);
  await touch.close();
}


async function invite() {
  const page = await open('ui=controls&tab=online', false);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, held } = window.__controls;
    const { account } = await import('/src/net/account.js');
    const { shareInvite, renewInvite } = await import('/src/net/invite.js');
    const { armButton } = await import('/src/ui/kit/arm.js');
    const calls = [];
    account.online = true;
    window.fetch = async (url, o) => {
      calls.push('fetch ' + (o?.method || 'GET') + ' ' + new URL(url, location.href).pathname + (o?.body?.includes('fresh') ? ' fresh' : ''));
      return Response.json({ token: 'T' + calls.length, expires: Date.now() + 864e5 });
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { calls.push('copy ' + new URL(text).searchParams.size); } }, configurable: true });
    navigator.share = async () => { calls.push('share'); };
    const toast = (text) => calls.push('toast ' + text);
    document.getElementById('btn-invite').addEventListener('click', () => shareInvite({ toast }));
    armButton(document.getElementById('btn-invite-new'), 'End the old link?').addEventListener('click', () => renewInvite({ toast }));
    Object.assign(window, { phone, held, calls });
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    phone.syncShortcuts(held.esc);
  });
  const press = (key) => page.keyboard.press(key);
  const calls = () => page.evaluate(async () => { await new Promise((done) => setTimeout(done, 50)); return calls.splice(0); });
  assert.equal(await page.locator('#btn-invite').getAttribute('data-keycap'), '6');
  assert.equal(await page.locator('#btn-invite-new').getAttribute('data-keycap'), null);
  await page.keyboard.down('6');
  await page.keyboard.down('6');
  await page.keyboard.up('6');
  const first = await calls();
  assert.deepEqual(first.filter((c) => !c.startsWith('copy')), ['fetch POST /api/invite', 'toast Invite link copied']);
  assert.equal(first.filter((c) => c.startsWith('copy')).length, 1);
  for (const key of ['Shift+6', 'Control+6']) await press(key);
  await page.locator('#opt-chat').focus();
  await press('6');
  await page.evaluate(() => document.activeElement.blur());
  assert.deepEqual(await calls(), []);
  for (const key of ['7', '8', '9', '0']) await press(key);
  assert.deepEqual(await calls(), []);
  await page.click('[data-tab="world"]');
  await press('6');
  assert.deepEqual(await calls(), []);
  await page.click('[data-tab="online"]');
  await page.click('#btn-invite');
  assert.equal((await calls()).filter((c) => c === 'share').length, 0);
  await page.close();

  const touch = await open('ui=controls&tab=online', true);
  assert.equal(await touch.locator('#btn-invite').getAttribute('data-keycap'), null);
  await touch.close();
}

try {
  await controls();
  await resets();
  await invite();
  await touch();
  await guide(false);
  await guide(true);
  assert.deepEqual(errors, []);
  console.log('Menu shortcuts: desktop, touch and the Tips guide passed');
} finally {
  await browser.close();
}
