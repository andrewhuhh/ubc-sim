// The phone's actions that can't be taken back keep their native keyboard safety (src/ui/phone/keyconfirm.js) with no
// assigned key: on the real Phone held through player/held.js (tools/capture-phoneinput.js), Settings' two resets,
// a bank Pay and a friend's Remove and Block on their profile act on one click, while a focused Enter or Space arms
// them ("Click to confirm") and only a second fresh press after the kit's guard confirms. A held Enter, a held key
// carried onto the button by a focus change and a modified key never act, and Esc disarms. Touch taps act at once.
// node tools/keyconfirm-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const failures = [];

async function mount(view, touch = false) {
  const page = await browser.newPage(touch ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 } : { viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (err) => failures.push(err.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world|chunks|tileload)\.js$/.test(pathname)) {
      failures.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=phonehome&arg=resident.input');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async (view) => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone } = window.shell;
    window.acted = [];
    window.__transfers.open.push({ id: 'req', kind: 'request', mine: false, state: 'pending', c: 1500, code: 'zz', name: 'Robin', at: Date.now() - 60e3, until: Date.now() + 86400e3 });
    window.__transfers.answer = async (act, id) => { window.acted.push(act + ':' + id); };
    window.__social.act = async (act) => {
      window.acted.push(act);
      setTimeout(() => { for (const b of phone.root.querySelectorAll('.pf-more button:disabled')) b.disabled = false; }, 50);
      return act === 'block' ? 'offline' : null;
    };
    const { ControlsPanel } = await import('/src/ui/controls.js');
    new ControlsPanel(phone.root.querySelector('#keybinds'));
    const { reset } = window.shell.K;
    window.shell.K.reset = function () { window.acted.push('keys'); return reset.call(this); };
    phone.root.addEventListener('click', (e) => { if (e.target.closest('#btn-reset-tips')) window.acted.push('tips'); });
    if (view === 'profile') {
      phone.openApp('friends');
      await new Promise((r) => setTimeout(r, 100));
      phone.root.querySelector('[data-app="friends"] .fr-friend .fr-name[data-act="profile"]').click();
    } else phone.openApp(view);
    if (view === 'settings') phone.root.querySelector('[data-tab="controls"]').click();
  }, view);
  await page.waitForTimeout(300);
  return page;
}

const acted = (page) => page.evaluate(() => window.acted.splice(0));
const armed = (page, sel) => page.locator(sel).evaluate((b) => b.classList.contains('armed'));
const kbds = (page) => page.locator('.ph-device :is([data-keycap], [data-phone-key], [data-shortcut])').count();

async function guarded(page, sel, effect, name) {
  const b = page.locator(sel);
  await b.scrollIntoViewIfNeeded();
  assert.equal(await kbds(page), 0, name + ': no caps');
  await b.click();
  await page.waitForTimeout(300);
  assert.deepEqual(await acted(page), [effect], name + ': one click acts at once');
  assert.equal(await armed(page, sel), false, name + ': a click never arms');

  for (const key of ['Enter', 'Space']) {
    await b.focus();
    await page.keyboard.press(key);
    assert.equal(await armed(page, sel), true, name + ': ' + key + ' arms');
    assert.equal(await b.textContent(), 'Click to confirm', name + ': ' + key + ' asks');
    assert.deepEqual(await acted(page), [], name + ': first ' + key + ' does not act');
    await page.keyboard.press(key);
    assert.deepEqual(await acted(page), [], name + ': a second ' + key + ' inside the guard does not act');
    await page.waitForTimeout(400);
    await page.keyboard.press(key);
    assert.deepEqual(await acted(page), [effect], name + ': a fresh ' + key + ' confirms');
    assert.equal(await armed(page, sel), false, name + ': confirmed disarms');
    await page.waitForTimeout(100);
  }

  await b.focus();
  await page.keyboard.down('Enter');
  for (let i = 0; i < 12; i++) await page.keyboard.down('Enter');
  await page.waitForTimeout(600);
  await page.keyboard.up('Enter');
  assert.deepEqual(await acted(page), [], name + ': a held Enter never acts');
  await page.keyboard.press('Escape');
  assert.equal(await armed(page, sel), false, name + ': Esc disarms');

  await b.focus();
  for (const key of ['Shift+Enter', 'Control+Enter', 'Alt+Space']) await page.keyboard.press(key);
  assert.equal(await armed(page, sel), false, name + ': modified keys never arm');
  assert.deepEqual(await acted(page), [], name + ': modified keys never act');

  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('Enter');
  await b.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await armed(page, sel), false, name + ': a held Enter carried onto it never arms');
  assert.deepEqual(await acted(page), [], name + ': a held Enter carried onto it never acts');

  await b.focus();
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  assert.deepEqual(await acted(page), [effect], name + ': after a carried Enter, two fresh Enters confirm');
  await page.waitForTimeout(100);
  await b.click();
  assert.deepEqual(await acted(page), [effect], name + ': a click after a keyboard confirm still acts at once');
}

const settings = await mount('settings');
await guarded(settings, '#keybinds [data-reset]', 'keys', 'Reset keys');
await settings.evaluate(() => window.shell.phone.root.querySelector('[data-tab="world"]').click());
await settings.waitForTimeout(100);
const tips = settings.locator('#btn-reset-tips');
if (await tips.isVisible()) await guarded(settings, '#btn-reset-tips', 'tips', 'Reset tips');
else failures.push('Reset tips not visible');
const plain = settings.locator('[data-tab="controls"]');
await plain.focus();
await settings.keyboard.press('Enter');
assert.equal(await armed(settings, '[data-tab="controls"]'), false, 'an ordinary button stays one press');
await settings.close();

const bank = await mount('bank');
await guarded(bank, '[data-app="bank"] [data-act="pay"][data-id="req"]', 'pay:req', 'Bank Pay');
await bank.close();

const profile = await mount('profile');
await guarded(profile, '[data-app="profile"] .pf-more [data-act="remove"]', 'remove', 'Profile Remove');
await guarded(profile, '[data-app="profile"] .pf-more [data-act="block"]', 'block', 'Profile Block');
await profile.close();

const touch = await mount('bank', true);
const pay = '[data-app="bank"] [data-act="pay"][data-id="req"]';
await touch.locator(pay).scrollIntoViewIfNeeded();
await touch.tap(pay);
assert.deepEqual(await acted(touch), ['pay:req'], 'touch: one tap pays');
assert.equal(await touch.locator(pay).evaluate((b) => b.classList.contains('armed')), false, 'touch: a tap never arms');
await touch.close();

await browser.close();
assert.deepEqual(failures, [], 'page errors or blocked requests');
console.log('keyconfirm: ok (Reset keys, Reset tips, Bank Pay, Profile Remove and Block: click and tap at once; fresh Enter/Space arm then confirm; held, carried and modified keys never act)');
