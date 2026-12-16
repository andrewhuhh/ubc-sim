// The in-game phone takes no added shortcuts (AGENTS.md: shortcuts belong to gameplay UI and popups, not the phone): on the
// real Phone with every app main.js adds (tools/capture-phonehome.js) held through player/held.js
// (tools/capture-phoneinput.js), no screen shows a keycap or shortcut, and the pass's keys (digits, brackets, PgUp/PgDn,
// H, G, F2) do nothing on the home screen, in every app, the tray and the banner. What the phone had before stays: the
// phone, map, players and tips keys, Esc back, Arrow paging, onboarding Enter, ordinary clicks and taps, and native Tab
// then Enter or Space on tray and banner rows and actions, where a held Enter never carries to the next focused button.
// Live-binding hints that came before the pass (kbd[data-act]: Feedback's F8 in Settings, the lock screen's legend) stay.
// node tools/phone-input-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const failures = [];
const PASS_KEYS = ['1', '2', '4', '5', '6', '7', '8', '9', '[', ']', 'PageUp', 'PageDown', 'h', 'g', 'Numpad1'];
const CHROME = '.ph-device :is([data-keycap], [data-shortcut], [data-phone-key], .fr-nav, .pf-nav, .money-steps, .pr-steps, .nl-steps, .kb-nav, .ph-note-nav, .ph-choice-nav)';

async function mount(width, height, touch, view = '') {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2.625 : 1 });
  page.on('pageerror', (err) => failures.push(err.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world|chunks|tileload)\.js$/.test(pathname)) {
      failures.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=phonehome&arg=resident.input' + (view ? '.' + view : ''));
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => {
    if (!window.capture.ok) throw Error(window.capture.error);
    Object.assign(window, shell);
  });
  if (touch) await page.addStyleTag({ content: ':root { --ui-safe-t:40px; --ui-safe-b:24px }' });
  return page;
}

function helpers(page, touch) {
  const tick = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const press = async (key) => { await page.keyboard.press(key); await tick(); };
  const state = () => page.evaluate(() => ({ app: phone.app, screen: phone.screen, tray: phone.trayOn, out: held.active === 'phone' }));
  const log = () => page.evaluate(() => shell.log.splice(0));
  const chrome = () => page.locator(CHROME).count();
  const kbds = () => page.locator('.ph-device kbd:not([data-act]):visible').count();
  const tap = (sel) => (touch ? page.tap(sel) : page.click(sel));
  return { tick, press, state, log, chrome, kbds, tap };
}

async function desktop(width, height) {
  const page = await mount(width, height, false);
  const { tick, press, state, log, chrome, kbds, tap } = helpers(page, false);
  await tick();
  assert.equal(await chrome(), 0, 'home chrome');
  assert.equal(await kbds(), 0, 'home kbd');
  for (const key of PASS_KEYS) await press(key);
  assert.deepEqual(await state(), { app: null, screen: 'home', tray: false, out: true }, 'home keys');
  assert.deepEqual(await log(), []);

  const tiles = await page.evaluate(() => [...phone.root.querySelectorAll('.ph-pages .ph-tile:not([hidden])')].map((b) => b.dataset.open));
  assert.ok(tiles.length >= 12, 'tiles ' + tiles.length);
  await tap('.ph-tile[data-open="' + tiles[0] + '"]');
  assert.notEqual((await state()).app, null, 'a tile click opens its app');
  const apps = await page.evaluate(() => [...phone.apps.keys()].filter((id) => !['camera', 'call', 'flip'].includes(id)));
  const seen = [];
  for (const id of apps) {
    await page.evaluate(() => phone.home());
    await tick();
    await page.evaluate((id) => phone.openApp(id), id);
    await page.waitForTimeout(250);
    const opened = (await state()).app;
    if (!opened) continue;
    seen.push(opened);
    assert.equal(await chrome(), 0, id + ' chrome');
    assert.equal(await kbds(), 0, id + ' kbd');
    await page.evaluate(() => document.activeElement?.blur());
    for (const key of PASS_KEYS) await press(key);
    const after = await state();
    assert.equal(after.app, opened, id + ' stayed on its app');
    assert.equal(after.tray, false, id + ' tray');
    assert.equal(await chrome(), 0, id + ' chrome after keys');
    assert.deepEqual(await log(), [], id + ' actions');
    await press('Escape');
    assert.notEqual((await state()).app, opened, id + ' Esc goes back');
  }
  console.log('  apps with no shortcuts and Esc back: ' + seen.join(', '));

  await page.evaluate(() => phone.home());
  await press('m');
  assert.equal((await state()).app, 'map', 'M opens Map');
  await press('m');
  assert.equal((await state()).out, false, 'M again puts the phone away');
  await page.evaluate(() => { held.open('phone'); phone.root.classList.add('held-in'); });
  await page.evaluate(() => phone.home());

  await page.setViewportSize({ width, height: 460 });
  await tick();
  if (await page.evaluate(() => phone.pager.children.length > 1)) {
    await press('ArrowRight');
    await page.waitForFunction(() => phone.pager.scrollLeft >= phone.pager.clientWidth - 1);
    await press('ArrowLeft');
    await page.waitForFunction(() => phone.pager.scrollLeft <= 1);
    console.log('  Arrow paging kept');
  }
  await page.setViewportSize({ width, height });
  await tick();

  await page.evaluate(() => { phone.notify(note('Robin'), false); phone.notify(note('Jules'), false); phone.notify(ask(), false); });
  await tap('.ph-inbox');
  await page.waitForTimeout(400);
  assert.equal((await state()).tray, true);
  assert.equal(await chrome(), 0, 'tray chrome');
  for (const key of PASS_KEYS) await press(key);
  assert.equal((await state()).tray, true, 'tray keys');
  assert.deepEqual(await log(), []);
  await page.locator('.ph-notes .note-act').first().focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await tick();
  assert.equal((await log()).length, 1, 'a held Enter answers once');
  await page.locator('.ph-notes .note-act').first().focus();
  await page.keyboard.press('Space');
  await tick();
  assert.equal((await log()).length, 1, 'Space answers a focused action');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.ph-note-open, .ph-notes .note-act')].every((b) => b.tabIndex === 0)), 'tray rows and actions stay in the Tab order');
  const row = page.locator('.ph-note-open').first();
  await row.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  assert.deepEqual(await state(), { app: 'friends', screen: 'app', tray: false, out: true }, 'Enter on a tray row opens it');

  await page.evaluate(() => phone.openApp('party'));
  await page.evaluate(() => notices.post(note('Robin')));
  await page.waitForFunction(() => getComputedStyle(phone.el.banner).opacity === '1');
  assert.equal(await page.locator('.ph-banner :is([data-shortcut], [data-keycap]:not([data-i="0"]))').count(), 0, 'banner chrome');
  for (const key of ['8', '9', 'Numpad9', 'h']) await press(key);
  assert.equal((await state()).app, 'party', 'banner keys');
  assert.deepEqual(await log(), []);
  await page.locator('.ph-banner [data-i="1"]').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.deepEqual(await log(), ['RobinDecline'], 'Enter on the banner action answers once');
  await page.evaluate(() => notices.post(note('Jules')));
  await page.waitForFunction(() => getComputedStyle(phone.el.banner).opacity === '1');
  await page.click('.ph-banner-open');
  await tick();
  assert.equal((await state()).app, 'friends', 'clicking the banner opens it');
  await page.close();

  const lock = await mount(width, height, false, 'lock');
  const L = helpers(lock, false);
  await L.tick();
  assert.equal(await lock.locator(CHROME).count(), 0, 'lock chrome');
  await L.press('Enter');
  assert.deepEqual(await L.log(), [], 'Enter on the lock screen does not play');
  await lock.click('.ph-lock .ph-go');
  assert.deepEqual(await L.log(), ['play']);
  await lock.close();

  const start = await mount(width, height, false, 'start');
  const S = helpers(start, false);
  await S.tick();
  assert.equal(await start.locator(CHROME).count(), 0, 'onboarding chrome');
  for (const key of ['1', '2', 'g']) await S.press(key);
  assert.equal(await start.evaluate(() => phone.step), 0, 'onboarding digits');
  assert.deepEqual(await S.log(), []);
  await start.keyboard.down('Enter');
  await start.keyboard.down('Enter');
  await start.keyboard.up('Enter');
  await S.tick();
  assert.deepEqual(await S.log(), ['quick', true, 'play'], 'onboarding Enter goes forward once');
  await start.close();

  const view = await mount(width, height, false, 'view');
  await helpers(view, false).tick();
  assert.equal(await view.locator('.ph-switch kbd, .ph-onboard kbd:not([data-act])').count(), 0, 'no Space cap on fun mode');
  await view.evaluate(() => phone.askName());
  await view.locator('.ph-input').selectText();
  await view.keyboard.type('Robin1 [9]');
  assert.equal(await view.locator('.ph-input').inputValue(), 'Robin1 [9]', 'typing keeps every key');
  await view.close();
  console.log(width + '×' + height + ' desktop: no phone shortcuts; native keys, paging, typing and clicks kept');
}

async function touch(width, height) {
  const page = await mount(width, height, true);
  const { tick, press, state, chrome, kbds } = helpers(page, true);
  await tick();
  assert.equal(await chrome(), 0);
  assert.equal(await kbds(), 0);
  const tiles = await page.evaluate(() => [...phone.pager.firstElementChild.querySelectorAll('.ph-tile:not([hidden])')].map((b) => b.dataset.open));
  for (const id of tiles) {
    await page.evaluate(() => phone.home());
    await tick();
    await page.tap('.ph-tile[data-open="' + id + '"]');
    await page.waitForTimeout(150);
    if ((await state()).app === null) continue;
    assert.equal(await chrome(), 0, id + ' chrome');
    await page.tap('.ph-homebar');
    assert.equal((await state()).app, null, id + ' home bar');
  }
  await page.tap('.ph-inbox');
  assert.equal((await state()).tray, true);
  await page.tap('.ph-grip');
  await page.waitForTimeout(400);
  assert.equal((await state()).tray, false);
  await press('1');
  assert.equal((await state()).app, null);
  await page.close();
  console.log(width + '×' + height + ' touch: no caps, taps kept');
}

try {
  await desktop(1280, 800);
  await touch(412, 915);
  await touch(360, 740);
  assert.deepEqual(failures, []);
  console.log('phone input: ok');
} finally {
  await browser.close();
}
