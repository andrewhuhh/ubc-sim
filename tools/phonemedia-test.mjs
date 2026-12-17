// Photos, the phone camera and Controls rebinding under real pointer, touch and native key input (no assigned phone
// keys), isolated: Photos and the camera on the held phone (ui=phonehome&arg=resident.input), Controls on Settings
// (ui=controls). Photos' Delete is a two-step arm with no timeout that never moves to another photo and dies with Esc,
// and a held or carried Enter never opens or deletes a photo. The camera's own layer keys (shutter on Enter over chat,
// pose, portrait, reset) fire once per press and leave a focused field alone. A rebinding slot listens on a fresh Enter
// but never captures the held one, the conflict prompt's Swap, Use both and Cancel work by click and focused Enter or
// Space, Esc closes it on the app, and a modifier-only key offers only OK. No network, world load or page error.
// node tools/phonemedia-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const failures = [];

async function mount(query, touch = false) {
  const page = await browser.newPage(touch ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 } : { viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => failures.push(err.message));
  await page.addInitScript(() => addEventListener('keydown', (e) => window.__probe?.(e), true));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world|chunks|tileload)\.js$/.test(pathname)) {
      failures.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?' + query);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  return page;
}

const wait = (page, ms) => page.waitForTimeout(ms);
const hold = async (page, key, n = 6) => {
  await page.keyboard.down(key);
  for (let i = 0; i < n; i++) {
    await wait(page, 40);
    await page.keyboard.down(key);
  }
  await page.keyboard.up(key);
};
const carry = async (page, key, target, n = 6) => {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down(key);
  await target.focus();
  for (let i = 0; i < n; i++) {
    await wait(page, 40);
    await page.keyboard.down(key);
  }
  await page.keyboard.up(key);
};

async function openPhotos(touch) {
  const page = await mount('ui=phonehome&arg=resident.input', touch);
  await page.evaluate(async () => {
    window.posts = [];
    const real = window.fetch;
    window.fetch = async (url, o) => {
      const path = new URL(url, location.href).pathname;
      if (!path.startsWith('/api/photos')) return real(url, o);
      if ((o?.method || 'GET') !== 'GET') window.posts.push(path);
      return new Response(JSON.stringify({ can: true, left: 2, photos: [] }), { headers: { 'Content-Type': 'application/json' } });
    };
    window.roll = await import('/src/ui/phone/photos.js');
    window.shell.phone.openApp('photos');
  });
  await page.locator('.pr-thumb').first().waitFor();
  return page;
}

const where = (page) => page.locator('.pr-cap b').textContent();
const count = (page) => page.evaluate(async () => (await window.roll.list()).length);
const armedDel = (page) => page.locator('.pr-del.armed').count();

async function photosDesktop() {
  const page = await openPhotos(false);
  const thumbs = page.locator('.pr-thumb');
  assert.equal(await thumbs.count(), 3);
  const names = await thumbs.evaluateAll((list) => list.map((t) => t.getAttribute('aria-label')));

  for (const key of ['Enter', 'NumpadEnter']) await carry(page, key, thumbs.first());
  assert.equal(await page.locator('.pr-full').count(), 0, 'a held Enter carried onto a thumbnail never opens it');
  await thumbs.first().click();
  await page.locator('.pr-full').waitFor();
  assert.equal(await where(page), names[0], 'a click opens the photo');

  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[1]);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[0]);
  await page.keyboard.press('ArrowLeft');
  await wait(page, 150);
  assert.equal(await where(page), names[0], 'the start of the gallery stops');
  assert.equal(await page.locator('[data-act="prev"]').isDisabled(), true);

  const del = page.locator('.pr-del');
  await del.click();
  assert.equal(await armedDel(page), 1, 'a click arms Delete');
  assert.equal(await del.textContent(), 'Click to confirm');
  await wait(page, 3000);
  assert.equal(await armedDel(page), 1, 'Delete has no timeout');
  assert.equal(await count(page), 3, 'Delete never deletes on its own');

  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[1]);
  assert.equal(await armedDel(page), 0, 'the arm never moves to another photo');
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[0]);
  assert.equal(await armedDel(page), 0, 'stepping back does not bring the arm back');
  await page.locator('[data-act="next"]').click();
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[1]);
  await del.click();
  await page.locator('[data-act="prev"]').click();
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[0]);
  assert.equal(await armedDel(page), 0, 'the Previous button drops the arm');
  assert.equal(await count(page), 3);

  await del.click();
  await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 60, height: 40 });
    await window.roll.add({ blob: await new Promise((r) => c.toBlob(r, 'image/jpeg')), thumb: c.toDataURL('image/jpeg'), w: 60, h: 40, at: Date.now(), where: 'Newest', x: 0, z: 0 });
  });
  await wait(page, 300);
  assert.equal(await where(page), names[0], 'a new photo keeps the open one');
  assert.equal(await armedDel(page), 0, 'a gallery change drops the arm');
  assert.equal(await count(page), 4);

  await del.click();
  await page.keyboard.press('Escape');
  await page.locator('.pr-full').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.pr-thumb').count(), 4, 'Esc returns to the grid');
  assert.equal(await page.evaluate(() => window.shell.phone.app), 'photos', 'Esc stays in Photos');
  assert.equal(await count(page), 4, 'Esc deletes nothing');
  const reopen = async () => {
    await page.locator('.pr-thumb[aria-label="' + names[0] + '"]').click();
    await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[0]);
  };
  await reopen();
  assert.equal(await armedDel(page), 0, 'Esc cancelled the arm');

  await del.focus();
  await hold(page, 'Enter', 8);
  await wait(page, 300);
  assert.equal(await count(page), 4, 'a held Enter never deletes');
  assert.equal(await armedDel(page), 1, 'a held Enter only arms');
  await page.keyboard.press('Escape');
  await page.locator('.pr-full').waitFor({ state: 'detached' });
  await reopen();

  await del.focus();
  await hold(page, 'Space', 8);
  await wait(page, 200);
  assert.equal(await armedDel(page), 1, 'a held Space arms once, on release');
  assert.equal(await count(page), 4);
  await carry(page, 'Enter', del);
  await wait(page, 300);
  assert.equal(await count(page), 4, 'a held Enter carried onto an armed Delete never deletes');
  await del.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent === t, names[1]);
  assert.equal(await count(page), 3, 'a fresh Enter on the armed Delete deletes one');
  assert.equal(await armedDel(page), 0, 'the neighbour opens unarmed');

  for (const key of ['Enter', 'NumpadEnter']) await carry(page, key, del);
  await wait(page, 200);
  assert.equal(await armedDel(page), 0, 'a held Enter carried onto Delete never arms');
  await del.click();
  await del.click();
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent !== t, names[1]);
  assert.equal(await count(page), 2, 'the second click deletes one');
  assert.deepEqual(await page.evaluate(() => window.posts), [], 'no photo is posted');
  await page.close();
}

async function photosTouch() {
  const page = await openPhotos(true);
  assert.equal(await page.evaluate(() => document.body.classList.contains('touch')), true);
  const first = await page.locator('.pr-thumb').first().getAttribute('aria-label');
  await page.locator('.pr-thumb').first().tap();
  await page.locator('.pr-full').waitFor();
  assert.equal(await where(page), first, 'a tap opens the photo');
  const del = page.locator('.pr-del');
  await del.tap();
  assert.equal(await armedDel(page), 1, 'the first tap arms Delete');
  assert.equal(await count(page), 3);
  await wait(page, 1500);
  assert.equal(await armedDel(page), 1, 'the touch arm has no timeout');
  await del.tap();
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent !== t, first);
  assert.equal(await count(page), 2, 'the second tap deletes one');
  assert.equal(await armedDel(page), 0);
  await page.locator('.ph-up').tap();
  await page.locator('.pr-full').waitFor({ state: 'detached' });
  await page.locator('.pr-thumb').first().tap();
  await page.locator('.pr-full').waitFor();
  const at = await where(page);
  await page.locator('.pr-del').tap();
  assert.equal(await armedDel(page), 1);
  await page.locator('[data-act="next"]').tap();
  await page.waitForFunction((t) => document.querySelector('.pr-cap b')?.textContent !== t, at);
  assert.equal(await armedDel(page), 0, 'a tap to another photo drops the arm');
  assert.equal(await count(page), 2);
  await page.close();
}

async function openCamera(touch) {
  const page = await mount('ui=phonehome&arg=resident.input', touch);
  await page.evaluate(async () => {
    const { bindings: K } = await import('/src/core/bindings.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const cam = window.__cam, calls = (window.calls = []);
    K.context(() => ({ camera: cam.active }));
    window.__probe = (e) => { if (opensChat(e, true)) calls.push('chat'); };
    Object.assign(cam.ctx.drone, { reset: () => calls.push('reset'), portrait: () => calls.push('portrait') });
    cam.ctx.sound = { shutter: () => calls.push('shutter') };
    window.shell.held.close();
    cam.open();
  });
  await page.locator('#viewfinder:not([hidden])').waitFor();
  return page;
}

const calls = (page) => page.evaluate(() => window.calls.splice(0));
const pose = (page) => page.locator('.vf-poses .on').getAttribute('data-pose');
const ready = (page) => page.evaluate(() => { window.__cam.pending = false; });

async function cameraDesktop() {
  const page = await openCamera(false);
  const order = await page.locator('.vf-poses [data-pose]').evaluateAll((list) => list.map((b) => b.dataset.pose));
  assert.equal(await pose(page), 'idle');
  const next = order[(order.indexOf('idle') + 1) % order.length];
  await page.keyboard.press('r');
  assert.equal(await pose(page), next, 'R steps the pose');
  await hold(page, 'KeyR');
  assert.equal(await pose(page), order[(order.indexOf(next) + 1) % order.length], 'a held R steps once');
  await page.locator('.vf-poses [data-pose="idle"]').click();
  assert.equal(await pose(page), 'idle', 'a click picks the pose');

  await page.keyboard.press('Enter');
  assert.deepEqual(await calls(page), ['shutter'], 'Enter is the shutter and chat does not take it');
  await ready(page);
  await page.keyboard.down('Enter');
  await ready(page);
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.deepEqual(await calls(page), ['shutter'], 'a held Enter shoots once');

  await page.keyboard.press('v');
  await page.keyboard.press('f');
  await page.locator('.vf-portrait').click();
  assert.deepEqual(await calls(page), ['portrait', 'reset', 'portrait'], 'V portrait, F reset and the Portrait button');
  await hold(page, 'KeyV');
  assert.deepEqual(await calls(page), ['portrait'], 'a held V frames once');

  await ready(page);
  await page.evaluate(() => document.body.appendChild(Object.assign(document.createElement('input'), { id: 'f' })).focus());
  for (const key of ['Enter', 'r', 'v', 'f']) await page.keyboard.press(key);
  assert.deepEqual(await calls(page), [], 'a focused field keeps its keys');
  assert.equal(await pose(page), 'idle');
  assert.equal(await page.locator('#f').inputValue(), 'rvf');
  await page.evaluate(() => document.getElementById('f').remove());

  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => window.__cam.active), false, 'Esc puts the camera away');
  await page.keyboard.press('Enter');
  assert.deepEqual(await calls(page), ['chat'], 'Enter opens chat once the camera is away');
  await page.close();
}

async function cameraTouch() {
  const page = await openCamera(true);
  await page.locator('.vf-shoot').tap();
  assert.deepEqual(await calls(page), ['shutter'], 'a tap on the shutter shoots');
  const other = await page.locator('.vf-poses [data-pose]').nth(1);
  const id = await other.getAttribute('data-pose');
  await other.tap();
  assert.equal(await pose(page), id, 'a tap picks the pose');
  await page.locator('.vf-portrait').tap();
  assert.deepEqual(await calls(page), ['portrait']);
  await page.close();
}

async function controls() {
  const page = await mount('ui=controls');
  await page.evaluate(async () => {
    const { phone, held } = window.__controls;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { ControlsPanel } = await import('/src/ui/controls.js');
    const { settingsApp } = await import('/src/ui/phone/settings.js');
    const doc = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
    const el = doc.querySelector('#phone > [data-app="settings"]');
    document.body.append(el);
    K.context(() => { throw new Error('Binding context not ready'); });
    try {
      new ControlsPanel(el.querySelector('#keybinds'));
      settingsApp({ sync() {} }).render(el, { shown: () => false, openApp() {} });
    } finally {
      K.context(() => ({}));
      el.remove();
    }
    Object.assign(window, { phone, held, K });
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  });
  const slot = page.locator('#phone .kb-slot[data-id="interact"][data-slot="0"]');
  const pop = page.locator('.kb-dim:not([hidden])');
  const keys = (...ids) => page.evaluate((ids) => ids.map((id) => K.keys(id)), ids);
  const shown = () => page.evaluate(() => [phone.screen, phone.app, document.querySelector('#phone .ph-seg .on')?.dataset.tab]);
  const conflict = async (key) => {
    await slot.click();
    await page.keyboard.press(key);
    await pop.waitFor();
  };

  for (const key of ['Enter', 'NumpadEnter']) await carry(page, key, slot);
  assert.equal(await page.locator('.kb-slot.on').count(), 0, 'a held Enter carried onto a slot never starts listening');

  await slot.focus();
  await page.keyboard.down('Enter');
  assert.equal(await page.locator('.kb-slot.on').textContent(), 'Press a key', 'a fresh Enter on a slot listens');
  for (let i = 0; i < 6; i++) {
    await wait(page, 40);
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  assert.equal(await page.locator('.kb-slot.on').textContent(), 'Press a key', 'the held Enter is not captured');
  assert.deepEqual(await keys('interact'), [['KeyE', null]]);

  await page.keyboard.press('3');
  await pop.waitFor();
  assert.match(await pop.locator('.ui-pop p').textContent(), /^3 is used by Choice 3/);
  assert.deepEqual(await pop.locator('button').allTextContents(), ['Swap', 'Use both', 'Cancel']);
  for (const key of ['3', 'Shift+1', 'Enter']) await page.keyboard.press(key);
  assert.equal(await pop.count(), 1, 'stray keys leave the prompt open');
  assert.deepEqual(await keys('interact'), [['KeyE', null]]);
  await pop.locator('[data-swap]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await pop.count(), 0);
  assert.deepEqual(await keys('interact', 'weapon3'), [['Digit3', null], ['KeyE', 'Numpad3']], 'a focused Enter on Swap swaps');
  assert.deepEqual(await shown(), ['app', 'settings', 'controls']);

  await page.evaluate(() => K.reset());
  await conflict('3');
  await pop.locator('[data-swap]').click();
  assert.deepEqual(await keys('interact', 'weapon3'), [['Digit3', null], ['KeyE', 'Numpad3']], 'a click on Swap swaps');

  await page.evaluate(() => K.reset());
  await conflict('j');
  await pop.locator('[data-both]').click();
  assert.deepEqual(await keys('interact', 'handbook'), [['KeyJ', null], ['KeyJ', null]], 'a click on Use both binds both');
  await page.evaluate(() => K.reset());
  await conflict('j');
  await pop.locator('[data-both]').focus();
  await page.keyboard.press('Space');
  assert.deepEqual(await keys('interact', 'handbook'), [['KeyJ', null], ['KeyJ', null]], 'a focused Space on Use both binds both');

  await page.evaluate(() => K.reset());
  await conflict('1');
  await pop.locator('[data-cancel]').click();
  assert.equal(await pop.count(), 0);
  assert.deepEqual(await keys('interact', 'weapon1'), [['KeyE', null], ['Digit1', 'Numpad1']], 'a click on Cancel binds nothing');
  await conflict('1');
  await pop.locator('[data-cancel]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await pop.count(), 0);
  assert.deepEqual(await keys('interact', 'weapon1'), [['KeyE', null], ['Digit1', 'Numpad1']], 'a focused Enter on Cancel binds nothing');

  await slot.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('3');
  await pop.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await pop.count(), 0, 'Esc closes the prompt');
  assert.deepEqual(await keys('interact'), [['KeyE', null]], 'Esc binds nothing');
  assert.deepEqual(await shown(), ['app', 'settings', 'controls'], 'Esc keeps the phone on Controls');

  await slot.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.kb-slot.on').count(), 0, 'Esc stops listening');
  assert.deepEqual(await shown(), ['app', 'settings', 'controls'], 'Esc while listening keeps the phone on Controls');

  await slot.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('BracketRight');
  assert.equal(await pop.count(), 0);
  assert.deepEqual(await keys('interact'), [['BracketRight', null]], 'a free key binds at once');

  await page.evaluate(() => K.reset());
  await conflict('Meta');
  assert.match(await pop.locator('.ui-pop p').textContent(), /can't be bound/);
  assert.deepEqual(await pop.locator('button').evaluateAll((list) => list.map((b) => [b.textContent, b.hasAttribute('data-cancel')])), [['OK', true]], 'a modifier-only key offers only OK');
  await page.keyboard.press('1');
  assert.equal(await pop.count(), 1, 'a key after it is not captured');
  await pop.locator('[data-cancel]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await pop.count(), 0);
  assert.deepEqual(await keys('interact', 'weapon1'), [['KeyE', null], ['Digit1', 'Numpad1']], 'Meta binds nothing');
  await page.close();
}

try {
  await photosDesktop();
  await photosTouch();
  await cameraDesktop();
  await cameraTouch();
  await controls();
  assert.deepEqual(failures, []);
  console.log('Phone media and Controls: desktop and touch passed');
} finally {
  await browser.close();
}
