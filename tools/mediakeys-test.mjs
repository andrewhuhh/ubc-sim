// Camera, Photos and Newsletter keyboard shortcuts (ui/phone/camera.js, roll.js, newsletter.js, newsphoto.js) under real
// key events in isolated Chromium: stand-in photos and routes, inert callbacks, no world load. node tools/mediakeys-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];

async function open(arg, touch) {
  const page = await browser.newPage(touch ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : {});
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(data)\/|\/(main|world)\.js$/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=mediakeys&arg=' + arg);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  await page.evaluate(() => {
    const world = (window.world = []);
    addEventListener('keydown', (e) => world.push(e.code));
    window.calls = __media.calls;
    addEventListener('keydown', (e) => {
      if (!__media.held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.modal = (on) => (on ? __media.pushEsc : __media.popEsc)(__media.noop ??= () => {});
  });
  return page;
}

const caps = (page) => page.evaluate(() => {
  __media.phone.syncShortcuts(__media.held.esc);
  return [...(document.querySelector('#phone .ph-app-body > [data-app="' + __media.phone.app + '"]')?.querySelectorAll('[data-keycap]') || [])].filter((b) => getComputedStyle(b, '::before').display !== 'none' && b.checkVisibility()).map((b) => b.dataset.keycap);
});
const wait = (page, ms) => page.waitForTimeout(ms);
const caption = (page) => page.locator('.pr-cap b').textContent();
const sel = (page) => page.locator('.pr-sel').getAttribute('data-id');
const count = (page) => page.evaluate(async () => (await __media.photos.list()).length);

async function desktop() {
  const page = await open('photos');
  const press = (k) => page.keyboard.press(k);
  assert.equal(await page.evaluate(() => __media.lookups), 0, 'no live binding lookups before the apps open');
  assert.equal(await page.locator('#viewfinder [data-shortcut]').count(), 0);
  const ids = await page.evaluate(async () => (await __media.photos.list()).map((p) => p.id));
  assert.equal(ids.length, 30);
  assert.equal(await sel(page), String(ids[0]));
  assert.deepEqual((await caps(page)).sort(), ['1', 'PgDn', 'PgUp']);
  await press('PageDown');
  assert.equal(await sel(page), String(ids[1]));
  await press('PageUp');
  await press('PageUp');
  assert.equal(await sel(page), String(ids[29]), 'wraps to the last of a long gallery');
  assert.ok(await page.locator('.pr-sel').evaluate((t) => t.checkVisibility() && t.getBoundingClientRect().bottom <= innerHeight), 'selection scrolled into view');

  // selection follows the photo by id through reorder, additions and removals
  await page.evaluate(async () => {
    const { scene } = await import('/tools/capture-newsphotos.js');
    const big = scene(1, 320, 180), blob = await new Promise((d) => big.toBlob(d, 'image/jpeg', 0.7));
    await __media.photos.add({ blob, thumb: scene(1, 60, 34).toDataURL('image/jpeg', 0.7), w: 320, h: 180, at: Date.UTC(2026, 11, 20), where: 'Newest', pinned: true });
  });
  await wait(page, 300);
  assert.equal(await sel(page), String(ids[29]));
  await page.evaluate((id) => __media.photos.remove(id), ids[3]);
  await wait(page, 300);
  assert.equal(await sel(page), String(ids[29]));
  await page.evaluate((id) => __media.photos.remove(id), ids[29]);
  await wait(page, 300);
  assert.equal(await sel(page), String(ids[28]), 'removed selection moves to its neighbour');

  // held and mid-hold focus changes never open a photo
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await page.locator('.pr-sel').focus();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.evaluate(() => document.activeElement.blur());
    assert.equal(await page.locator('.pr-full').count(), 0, key + ' held');
  }

  // open the selected photo, step, pin, hold
  await press('Digit1');
  await page.locator('.pr-full').waitFor();
  const first = await caption(page);
  assert.deepEqual((await caps(page)).sort(), ['1', '2', '9', '←']);
  await press('ArrowLeft');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b').textContent !== t, first);
  assert.deepEqual((await caps(page)).sort(), ['1', '2', '9', '←', '→'].sort());
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction((t) => document.querySelector('.pr-cap b').textContent === t, first);
  await page.evaluate(() => (window.world.length = 0));
  await press('ArrowRight');
  await wait(page, 150);
  assert.equal(await caption(page), first, 'the end of the gallery consumes the key');
  const id = await page.evaluate(() => __media.phone.apps.get('photos') && document.querySelector('.pr-del').dataset.photo);
  const pinned = () => page.evaluate(async (i) => (await __media.photos.get(Number(i))).pinned, id);
  const was = await pinned();
  await press('Digit1');
  await wait(page, 300);
  assert.equal(await pinned(), !was);
  await press('Numpad1');
  await wait(page, 300);
  assert.equal(await pinned(), was);

  // Delete keeps its local two-step arm (no timeout): first fresh press arms, a held press never confirms, the next fresh press deletes
  const n = await count(page);
  await press('Digit9');
  assert.equal(await page.locator('.pr-del.armed').count(), 1);
  await wait(page, 4000);
  assert.equal(await page.locator('.pr-del.armed').count(), 1, 'no new timeout');
  await page.keyboard.down('Digit9');
  await page.keyboard.down('Digit9');
  await page.keyboard.up('Digit9');
  await wait(page, 400);
  assert.equal(await count(page), n - 1);
  await page.locator('.pr-full').waitFor();
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  await press('Digit9');
  assert.equal(await page.locator('.pr-del.armed').count(), 1);
  await press('ArrowLeft');
  await wait(page, 300);
  assert.equal(await page.locator('.pr-del.armed').count(), 0, 'armed state never moves to another photo');
  await press('Digit9');
  await press('Escape');
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  assert.equal(await page.locator('.pr-full').count(), 0, 'Escape leaves the photo, cancelling the arm');
  assert.equal(await count(page), n - 1);
  await press('Digit1');
  await page.locator('.pr-full').waitFor();

  // newsletter submission: Open and Cancel have keys, consent and withdrawal have none
  assert.equal(await page.locator('[data-act="nl-open"]').getAttribute('data-keycap'), '2');
  await press('Digit2');
  await page.locator('[data-nl="caption"]').waitFor();
  assert.equal(await page.locator('[data-act="nl-cancel"]').getAttribute('data-keycap'), '3');
  assert.equal(await page.locator('[data-act="nl-send"]').getAttribute('data-shortcut'), null);
  await press('Digit3');
  assert.equal(await page.locator('[data-nl="caption"]').inputValue(), '3');
  await press('Enter');
  await page.evaluate(() => document.activeElement.blur());
  await press('Digit3');
  await page.locator('[data-nl="caption"]').waitFor({ state: 'detached' });
  assert.ok((await page.evaluate(() => __media.calls)).every((c) => !c.startsWith('POST')), 'no submission');

  // owners: chat, tray, modal, fields, IME, shell busy
  await page.evaluate(() => { window.world.length = 0; __media.calls.length = 0; });
  await press('Enter');
  assert.deepEqual(await page.evaluate(() => __media.calls), ['chat']);
  await page.evaluate(() => modal(true));
  assert.deepEqual(await caps(page), []);
  const before = await page.locator('.pr-full').count();
  await press('Digit9');
  await press('ArrowRight');
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  await page.evaluate(() => modal(false));
  assert.ok((await caps(page)).length > 0);
  await page.evaluate(() => { __media.phone.openTray(true); });
  assert.deepEqual(await caps(page), []);
  await press('Digit9');
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  await page.evaluate(() => __media.phone.openTray(false));
  await page.evaluate(() => { __media.phone.ctx.shortcutBusy = () => true; });
  await press('Digit9');
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  await page.evaluate(() => { __media.phone.ctx.shortcutBusy = () => false; });
  await page.evaluate(() => document.body.appendChild(document.createElement('input')).focus());
  await press('Digit9');
  assert.equal(await page.locator('.pr-del.armed').count(), 0);
  await page.evaluate(() => document.querySelector('body > input').remove());
  await press('Escape');
  assert.equal(await page.locator('.pr-full').count(), 0, 'Escape returns to the grid');
  assert.equal(before, 1);
  assert.ok(await page.locator('.pr-sel').count() === 1, 'selection survives the return');

  // remap follows live bindings
  await page.evaluate(() => __media.K.set('weapon1', 0, 'BracketLeft'));
  assert.equal(await page.locator('.pr-sel').getAttribute('data-keycap'), '[');
  await press('Digit1');
  assert.equal(await page.locator('.pr-full').count(), 0);
  await press('BracketLeft');
  await page.locator('.pr-full').waitFor();
  await page.evaluate(() => __media.K.reset());
  assert.equal(await page.locator('[data-act="pin"]').getAttribute('data-keycap'), '1');
  await page.close();
}

async function news() {
  const page = await open('news');
  const press = (k) => page.keyboard.press(k);
  assert.deepEqual(await caps(page), ['1', '2', '3', '4']);
  await press('Digit3');
  await page.locator('.nl-past').waitFor();
  assert.ok((await caps(page)).includes('PgDn'));
  await press('Digit5');
  assert.equal(await page.locator('.nl-back').count(), 0, 'nothing selected, nothing opens');
  await press('PageDown');
  assert.equal(await page.locator('.nl-sel').getAttribute('data-n'), '12');
  await press('PageUp');
  assert.equal(await page.locator('.nl-sel').getAttribute('data-n'), '2', 'wraps');
  await press('PageDown');
  await press('PageDown');
  await press('Digit4');
  await press('Digit3');
  assert.equal(await page.locator('.nl-sel').getAttribute('data-n'), '11', 'selection follows the issue, not the row');
  await page.keyboard.down('Digit5');
  await page.keyboard.down('Digit5');
  await page.keyboard.up('Digit5');
  await page.locator('.nl-back').waitFor();
  assert.equal(await page.locator('.nl-back').getAttribute('data-keycap'), '5');
  await press('Digit5');
  await page.locator('.nl-past').waitFor();
  assert.equal(await page.locator('.nl-sel').getAttribute('data-n'), '11');
  await press('Digit2');
  assert.equal(await page.locator('.nl-tabs .on').getAttribute('data-tab'), 'midweek');
  await press('Numpad1');
  assert.equal(await page.locator('.nl-tabs .on').getAttribute('data-tab'), 'issue');
  assert.equal(await page.locator('[data-report]').count(), 0);
  await page.evaluate(() => __media.K.set('weapon3', 0, 'BracketRight'));
  assert.equal(await page.locator('[data-tab="past"]').getAttribute('data-keycap'), ']');
  await press('Digit3');
  assert.equal(await page.locator('.nl-tabs .on').getAttribute('data-tab'), 'issue');
  await press(']');
  assert.equal(await page.locator('.nl-tabs .on').getAttribute('data-tab'), 'past');
  await page.evaluate(() => __media.K.reset());
  await page.evaluate(() => modal(true));
  await press('Digit1');
  assert.equal(await page.locator('.nl-tabs .on').getAttribute('data-tab'), 'past');
  await page.evaluate(() => modal(false));
  await page.evaluate(() => { document.activeElement.blur(); __media.phone.openApp('photos'); __media.phone.openApp('news'); });
  assert.deepEqual((await caps(page)).slice(0, 4), ['1', '2', '3', '4']);
  await page.close();
}

async function camera() {
  const page = await open('camera');
  const press = (k) => page.keyboard.press(k);
  assert.equal(await page.locator('#viewfinder .vf-portrait').getAttribute('data-keycap'), 'V');
  assert.equal(await page.locator('.vf-poses [data-keycap]').textContent(), 'Walk');
  assert.equal(await page.locator('.vf-poses [data-keycap]').getAttribute('data-keycap'), 'R');
  assert.ok((await page.locator('.vf-keys').innerHTML()).includes('Enter'));
  await press('r');
  assert.equal(await page.locator('.vf-poses .on').textContent(), 'Walk');
  assert.equal(await page.locator('.vf-poses [data-keycap]').textContent(), 'Run');
  await press('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  const calls = await page.evaluate(() => __media.calls);
  assert.deepEqual(calls.filter((c) => c === 'chat'), [], 'chat does not take the shutter key');
  await press('v');
  await press('f');
  assert.deepEqual((await page.evaluate(() => __media.calls)).filter((c) => ['portrait', 'reset'].includes(c)), ['portrait', 'reset']);
  await page.evaluate(() => { document.body.appendChild(Object.assign(document.createElement('input'), { id: 'f' })).focus(); __media.calls.length = 0; });
  await press('Enter');
  await press('r');
  assert.deepEqual(await page.evaluate(() => __media.calls), [], 'a focused field keeps its keys');
  await page.evaluate(() => document.getElementById('f').remove());
  await page.evaluate(() => __media.K.set('pose', 0, 'BracketLeft'));
  assert.equal(await page.locator('.vf-poses [data-keycap]').getAttribute('data-keycap'), '[');
  await page.evaluate(() => __media.K.reset());
  await page.evaluate(() => __media.camera.close());
  await page.evaluate(() => __media.K.set('pose', 0, 'BracketLeft'));
  await page.evaluate(() => __media.K.reset());
  await press('Enter');
  assert.deepEqual(await page.evaluate(() => __media.calls.filter((c) => c === 'chat').length), 1, 'Enter opens chat when the camera is away');
  await page.close();
}

async function touch(arg) {
  const page = await open(arg, true);
  assert.equal(await page.locator('#phone [data-keycap], #phone [data-shortcut], .pr-steps, .nl-steps').count(), 0, arg + ' has no keycaps on touch');
  if (arg === 'photos') {
    await page.locator('.pr-thumb').first().tap();
    await page.locator('.pr-full').waitFor();
    assert.equal(await page.locator('.pr-full [data-keycap]').count(), 0);
    await page.keyboard.press('Digit9');
    assert.equal(await page.locator('.pr-del.armed').count(), 0);
    await page.locator('.pr-del').tap();
    assert.equal(await page.locator('.pr-del.armed').count(), 1);
    await page.keyboard.press('Digit1');
    assert.equal(await page.locator('.pr-del.armed').count(), 1, 'touch Delete keeps its tap arm');
    await page.locator('.pr-del').tap();
    await page.waitForFunction(() => !document.querySelector('.pr-del.armed') || document.querySelector('.pr-full b')?.textContent !== 'Spot 30');
  }
  if (arg === 'news') {
    await page.locator('[data-tab="past"]').tap();
    await page.locator('.nl-past [data-n]').first().tap();
    await page.locator('.nl-back').waitFor();
    assert.equal(await page.locator('.nl-back[data-keycap]').count(), 0);
  }
  if (arg === 'camera') {
    assert.equal(await page.locator('#viewfinder [data-keycap]').count(), 0);
    await page.locator('.vf-shoot').tap();
    assert.ok((await page.evaluate(() => __media.calls)).includes('shutter'));
  }
  await page.close();
}

try {
  await desktop();
  await news();
  await camera();
  for (const arg of ['photos', 'news', 'camera']) await touch(arg);
  assert.deepEqual(errors, []);
  console.log('Media shortcuts: desktop and touch passed');
} finally {
  await browser.close();
}
