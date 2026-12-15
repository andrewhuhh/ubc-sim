import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];

async function check(touch) {
  const page = await browser.newPage(touch ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : {});
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world)\.js$/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=courier&arg=jobs');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, courier, held } = window.__courier;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { TableRail } = await import('/src/activities/casino/rail.js');
    const noop = () => {};
    const actions = [], world = [];
    document.body.append(Object.assign(document.createElement('div'), { id: 'hud' }));
    const rail = new TableRail((action) => actions.push(action), noop);
    K.context(() => ({ table: !!rail.game }));
    Object.assign(window, { phone, courier, held, K, actions, world, rail, modal: (on) => (on ? pushEsc : popEsc)(noop) });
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
    addEventListener('keydown', (e) => world.push(e.code));
  });
  const press = (key) => page.keyboard.press(key);
  const actions = () => page.evaluate(() => actions.splice(0));
  const rows = page.locator('[data-take]');
  const ids = () => rows.evaluateAll((list) => list.map((row) => row.dataset.take));
  const tabs = page.locator('.cx-tabs .on');
  const escHint = () => page.evaluate(() => {
    phone.syncShortcuts(held.esc);
    return !phone.upEsc.hidden;
  });
  const caps = () => page.evaluate(() => {
    phone.syncShortcuts(held.esc);
    return Array.from(document.querySelectorAll('[data-phone-key]')).filter((b) => b.dataset.keycap && getComputedStyle(b, '::before').display !== 'none').map((b) => b.dataset.keycap);
  });
  const first = (await ids())[0];
  assert.equal(await escHint(), !touch);
  if (touch) {
    assert.equal(await page.locator('.cx [data-keycap]').count(), 0);
    await press('8');
    await press('1');
    assert.equal(await tabs.getAttribute('data-tab'), 'jobs');
    assert.deepEqual(await actions(), []);
    await rows.first().tap();
    await page.tap('[data-track]');
    await page.tap('[data-cancel]');
    assert.deepEqual(await actions(), [first, 'track', 'drop']);
    return;
  }
  assert.equal(await rows.count(), 6);
  assert.equal(await rows.last().isDisabled(), true);
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await rows.first().focus();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    assert.deepEqual(await actions(), []);
    await rows.first().evaluate((b) => b.blur());
  }
  await page.locator('.cx-tabs [data-tab="active"]').focus();
  await press('Enter');
  assert.equal(await tabs.getAttribute('data-tab'), 'active');
  await press('7');
  await page.evaluate(() => world.splice(0));
  assert.deepEqual(await rows.evaluateAll((list) => list.map((row) => row.dataset.keycap || null)), ['1', '2', '3', '4', '5', null]);
  for (const key of ['Enter', 'Tab', 'e', 'w', 'm', 'F2', '6']) await press(key);
  assert.deepEqual(await page.evaluate(() => world.splice(0)), ['Enter', 'Tab', 'KeyE', 'KeyW', 'KeyM', 'F2', 'Digit6']);
  await page.evaluate(() => {
    const app = phone.apps.get('courier');
    app.shortcutRoot = (e) => e?.code === 'Digit1' ? null : app.el;
  });
  await press('1');
  assert.deepEqual(await actions(), []);
  assert.deepEqual(await page.evaluate(() => world.splice(0)), ['Digit1']);
  await page.evaluate(() => { const app = phone.apps.get('courier'); app.shortcutRoot = () => app.el; });
  await page.evaluate(() => phone.openTray(true));
  assert.equal(await escHint(), false);
  await press('1');
  await press('Escape');
  await page.evaluate(() => modal(true));
  assert.equal(await escHint(), false);
  await press('1');
  await page.evaluate(() => { modal(false); phone.ctx.shortcutBusy = () => true; });
  await press('1');
  await page.evaluate(() => { phone.ctx.shortcutBusy = () => false; document.body.appendChild(document.createElement('input')).focus(); });
  assert.equal(await escHint(), false);
  await press('1');
  await press('Escape');
  assert.equal(await escHint(), true);
  assert.deepEqual(await actions(), []);
  await press('8');
  assert.equal(await tabs.getAttribute('data-tab'), 'active');
  await press('Numpad7');
  assert.equal(await tabs.getAttribute('data-tab'), 'jobs');
  await page.evaluate(() => { K.set('forward', 0, 'Digit4'); K.set('weapon1', 0, 'BracketLeft'); courier.emit(); });
  assert.equal(await rows.first().getAttribute('data-keycap'), '[');
  assert.equal(await rows.nth(3).getAttribute('data-keycap'), 'Num 4');
  for (const key of ['4', '1']) await press(key);
  assert.deepEqual(await actions(), []);
  await page.keyboard.down('BracketLeft');
  await page.keyboard.down('BracketLeft');
  await page.keyboard.up('BracketLeft');
  assert.deepEqual(await actions(), [first]);
  await page.evaluate(async () => {
    const { setPhoneShortcut } = await import('/src/ui/phone/shortcuts.js');
    const app = phone.apps.get('courier');
    const extra = document.body.appendChild(document.createElement('button'));
    extra.style.cssText = 'position:fixed;top:0;left:0';
    extra.textContent = 'External';
    setPhoneShortcut(extra, '5');
    app.shortcutRoot = () => [app.el, extra];
    app.shortcutSelection = () => extra;
    extra.focus();
  });
  assert.deepEqual(await caps(), ['7', '8', '9', 'G', '5']);
  await page.locator('.ph-up').focus();
  assert.deepEqual(await caps(), []);
  await page.locator('.cx [data-track]').focus();
  assert.deepEqual(await caps(), ['G']);
  await page.evaluate(() => document.activeElement.blur());
  assert.deepEqual(await caps(), ['7', '8', '9', 'G', '5']);
  await page.evaluate(async () => {
    const { pushEsc } = await import('/src/core/escape.js');
    const ctx = { state: () => 'play', phoneEsc: () => held.active === 'phone' ? held.esc : null };
    pushEsc(rail.leave);
    pushEsc(held.esc);
    rail.show({ b: { id: 'test' }, fest: { ctx }, view: () => ({ rows: [[{ a: 'raise', label: 'Raise' }]] }) });
    await Promise.all(rail.el.getAnimations().map((a) => a.finished));
  });
  await page.evaluate(() => phone.syncShortcuts(held.esc));
  const track = page.locator('.cx [data-track]');
  assert.equal(await track.evaluate((b) => getComputedStyle(b, '::before').display), 'none');
  await press('g');
  await press('9');
  assert.deepEqual(await actions(), ['raise']);
  await page.evaluate(() => courier.emit());
  assert.equal(await track.getAttribute('data-keycap'), null);
  await page.evaluate(async () => {
    const { popEsc } = await import('/src/core/escape.js');
    popEsc(rail.leave);
    rail.hide();
  });
  assert.deepEqual(await caps(), ['7', '8', '9', 'G', '5']);
  assert.equal(await track.getAttribute('data-keycap'), 'G');
  await page.evaluate(() => modal(true));
  assert.deepEqual(await caps(), []);
  await press('g');
  await press('9');
  assert.deepEqual(await actions(), []);
  await page.evaluate(() => modal(false));
  assert.deepEqual(await caps(), ['7', '8', '9', 'G', '5']);
  await page.evaluate(async () => {
    const { armButton } = await import('/src/ui/kit/arm.js');
    armButton(document.querySelector('.cx [data-track]'), 'Track?');
  });
  await press('g');
  assert.equal(await escHint(), false);
  assert.deepEqual(await caps(), ['G']);
  await page.evaluate(() => modal(true));
  assert.deepEqual(await caps(), []);
  await page.evaluate(() => modal(false));
  assert.deepEqual(await caps(), ['G']);
  await press('Escape');
  assert.equal(await escHint(), true);
  assert.deepEqual(await actions(), []);
  await page.evaluate(() => {
    document.querySelector('.cx [data-track]').removeAttribute('data-arm');
    phone.apps.get('courier').shortcutSelection().remove();
  });
  await press('g');
  await page.keyboard.down('9');
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  assert.deepEqual(await actions(), ['track', 'drop']);
  await page.evaluate(() => {
    K.reset();
    courier.job = null;
    for (const row of courier.data.board) delete row.lock;
    courier.data.board.reverse();
  });
  await press('7');
  await press('6');
  assert.deepEqual(await actions(), []);
  await page.evaluate(() => K.set('forward', 0, 'PageDown'));
  await press('PageDown');
  assert.equal(await page.evaluate(() => phone.body.scrollTop), 0);
  await page.evaluate(() => K.reset());
  await press('PageDown');
  assert.ok(await page.evaluate(() => phone.body.scrollTop > 0));
  await press('PageUp');
  assert.equal(await page.evaluate(() => phone.body.scrollTop), 0);
  for (const [i, id] of (await ids()).entries()) {
    if (i >= 4) await press('PageDown');
    await press((i % 2 ? 'Numpad' : 'Digit') + (i + 1));
    assert.deepEqual(await actions(), [id]);
    await page.evaluate(() => { courier.job = null; });
    await press('7');
  }
  await press('Escape');
  assert.equal(await page.evaluate(() => phone.screen), 'home');
  await page.evaluate(() => {
    phone.addApp({ id: 'settings', name: 'Settings' });
    phone.addApp({ id: 'about', name: 'About' });
    phone.openApp('about');
  });
  assert.equal(await escHint(), false);
  await press('Escape');
  assert.equal(await page.evaluate(() => phone.screen), 'home');
  await page.evaluate(() => phone.openApp('courier', null, true));
  assert.equal(await escHint(), false);
  await press('n');
  await press('1');
  assert.deepEqual(await actions(), []);
}

try {
  await check(false);
  await check(true);
  assert.deepEqual(errors, []);
  console.log('Courier shortcuts: desktop and touch passed');
} finally {
  await browser.close();
}
