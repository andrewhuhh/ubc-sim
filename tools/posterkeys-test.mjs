// Poster keys in isolated Chromium (tools/capture-posterkeys.js): the phone's Posters app and the editor it opens take no
// shortcuts (pointer, touch, Ctrl+Z and Esc only); the close-up bar and the placement hold keep theirs, on desktop and touch.
// Every server call is a log.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function open(arg, touch) {
  const page = await browser.newPage(touch ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : {});
  page.on('pageerror', (e) => errors.push(arg + ': ' + e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api|data)\/|\/(main|world)\.js$/.test(pathname)) {
      errors.push(arg + ': ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=posterkeys&arg=' + arg);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => {
    if (!window.capture.ok) throw Error(window.capture.error);
    window.world = [];
    addEventListener('keydown', (e) => world.push(e.code));
  });
  const log = () => page.evaluate(() => window.__posters.log.splice(0));
  const caps = (sel) => page.evaluate((sel) => {
    return [...document.querySelectorAll(sel)].filter((b) => b.dataset.keycap && getComputedStyle(b, '::before').display !== 'none' && getComputedStyle(b, '::before').content !== 'none').map((b) => b.dataset.keycap);
  }, sel);
  return { page, log, caps, press: (key) => page.keyboard.press(key) };
}

async function hold(page, key) {
  await page.keyboard.down(key);
  await page.keyboard.down(key);
  await page.keyboard.up(key);
}

async function app(touch) {
  const { page, log, press } = await open('app', touch);
  const tap = (sel) => (touch ? page.tap(sel) : page.click(sel));
  assert.equal((await page.$$('[data-draft]')).length, 0, 'no keyboard selection marks');
  assert.equal(await page.locator('.ph-posters-draft').count(), 5);
  assert.equal(await page.locator('#phone [data-keycap], #phone [data-shortcut], #phone .ph-pst-steps').count(), 0);
  for (const key of ['1', '2', '3', '9', 'PageUp', 'PageDown', '[', ']']) await press(key);
  await wait(50);
  assert.deepEqual(await log(), []);
  await tap('.ph-posters [data-act="new"]');
  await wait(50);
  assert.deepEqual(await log(), [['close'], ['edit', null], ['open']]);
  await tap('.ph-posters-draft:nth-child(2) [data-act="place"]');
  assert.deepEqual((await log())[1][0], 'place');
  await page.close();
}

async function editor(touch) {
  const { page, log, press } = await open('editor', touch);
  const tap = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const tool = () => page.evaluate(() => document.querySelector('.pe-tool.on').getAttribute('aria-label'));
  const ink = () => page.evaluate(() => [...document.querySelectorAll('.pe-palette .pe-swatch')].findIndex((b) => b.classList.contains('on')));
  const stroke = () => page.evaluate(() => {
    const canvas = document.querySelector('.pe canvas');
    canvas.setPointerCapture = () => {};
    const r = canvas.getBoundingClientRect(), at = (x) => ({ pointerId: 7, isPrimary: true, button: 0, bubbles: true, clientX: r.left + x, clientY: r.top + 60 });
    canvas.dispatchEvent(new PointerEvent('pointerdown', at(40)));
    canvas.dispatchEvent(new PointerEvent('pointermove', at(120)));
    canvas.dispatchEvent(new PointerEvent('pointerup', at(120)));
  });
  assert.equal(await page.locator('.pe [data-keycap], .pe [data-shortcut], .pe kbd').count(), 0);
  for (const key of ['e', 'b', '4', 'a', '9', 's', 'x', '[', ']']) await press(key);
  assert.equal(await tool(), 'Brush');
  assert.equal(await ink(), 0);
  assert.equal(await page.locator('.pe-text').count(), 0);
  await tap('.pe-tool + .pe-tool');
  assert.equal(await tool(), 'Eraser');
  await stroke();
  assert.equal(await page.locator('.pe-undo').isDisabled(), false);
  await press('Control+z');
  assert.equal(await page.locator('.pe-undo').isDisabled(), true);
  await press('Escape');
  await press('Escape');
  await wait(50);
  assert.deepEqual(await log(), [['closed', false]]);
  await page.close();
}

async function view(touch) {
  const { page, log, caps, press } = await open('mine', touch);
  const bar = () => page.evaluate(() => ({
    text: [...document.querySelectorAll('.pv button')].map((b) => [getComputedStyle(b, '::before').display === 'none' ? '' : b.dataset.keycap, b.querySelector('span').textContent, b.querySelector('kbd')?.checkVisibility() ? 'Esc' : ''].filter(Boolean).join(' ')).join(' | '),
    keys: document.querySelector('.pv').classList.contains('pv-keys'),
  }));
  if (touch) {
    assert.equal(await page.locator('.pv [data-keycap], .pv kbd').count(), 0);
    await press('9');
    await page.tap('[data-act="down"]');
    await wait(400);
    await page.tap('[data-act="down"]');
    assert.deepEqual(await log(), [['down', 'p1']]);
    await press('Escape');
    assert.equal(await page.locator('.pv').isHidden(), true);
    return page.close();
  }
  await wait(50);
  assert.deepEqual(await bar(), { text: 'Close Esc | 9 Take down', keys: true });
  assert.deepEqual(await caps('.pv button'), ['9']);
  await page.keyboard.down('9');
  assert.equal((await bar()).text, 'Close Esc | 9 Click to confirm');
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  assert.deepEqual(await log(), []);
  await page.evaluate(() => { window.__posters.posters.close(); window.__posters.posters.viewing = null; window.__posters.view('p2', true); });
  assert.equal((await bar()).text, 'Close Esc | 9 Take down');
  const dead = async (setup, undo) => {
    await page.evaluate(setup);
    await wait(50);
    assert.equal((await bar()).keys, false);
    await press('9');
    await press('9');
    assert.equal((await bar()).text.includes('Take down'), true);
    await page.evaluate(undo);
    await wait(50);
    assert.equal((await bar()).keys, true);
  };
  await dead(() => { window.__posters.state.chat = true; }, () => { window.__posters.state.chat = false; });
  await dead(async () => { const { pushEsc } = await import('/src/core/escape.js'); window.modal = () => true; pushEsc(window.modal); },
    async () => { const { popEsc } = await import('/src/core/escape.js'); popEsc(window.modal); });
  await dead(() => document.body.appendChild(document.createElement('input')).focus(), () => document.activeElement.remove());
  await page.evaluate(() => world.splice(0));
  await press('9');
  await press('w');
  assert.deepEqual(await page.evaluate(() => world.splice(0)), ['KeyW']);
  await press('9');
  assert.deepEqual(await log(), [['down', 'p2']]);
  await page.evaluate(async () => { const { bindings: K } = await import('/src/core/bindings.js'); K.set('emote', 0, 'Digit9'); window.__posters.posters.close(); window.__posters.posters.viewing = null; window.__posters.view('p3', true); });
  assert.deepEqual(await caps('.pv button'), ['Num 9']);
  await page.evaluate(() => world.splice(0));
  await press('9');
  await press('9');
  assert.deepEqual(await log(), []);
  assert.deepEqual(await page.evaluate(() => world.splice(0)), ['Digit9', 'Digit9']);
  await press('Numpad9');
  await press('Numpad9');
  assert.deepEqual(await log(), [['down', 'p3']]);
  await page.evaluate(() => { window.__posters.posters.close(); window.__posters.posters.viewing = null; window.__posters.view('p4', false); });
  await wait(50);
  assert.deepEqual(await bar(), { text: 'Close Esc | Report', keys: true });
  for (const key of ['9', 'Enter', 'r', 'e']) await press(key);
  assert.deepEqual(await log(), []);
  await page.evaluate(() => { window.__posters.state.busy = true; });
  await wait(100);
  assert.equal(await page.locator('.pv').isHidden(), true);
  await page.close();
}

async function place(touch) {
  const { page, log, press } = await open('place', touch);
  const placing = () => page.evaluate(() => !!window.__posters.posters.placing);
  const set = (o) => page.evaluate((o) => Object.assign(window.__posters.state, o), o);
  assert.equal(await placing(), true);
  if (touch) {
    assert.equal(await page.locator('.pv [data-keycap], .pv kbd').count(), 0);
    const holdPlace = (ms) => page.evaluate(async (ms) => {
      const b = document.querySelector('[data-act="place"]'), o = { bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true };
      b.dispatchEvent(new PointerEvent('pointerdown', o));
      await new Promise((done) => setTimeout(done, ms));
      b.dispatchEvent(new PointerEvent('pointerup', o));
    }, ms);
    await holdPlace(120);
    await holdPlace(600);
    for (const key of ['e', 'Enter', ' ']) await press(key);
    assert.deepEqual(await log(), []);
    await holdPlace(1300);
    assert.deepEqual(await log(), [['pin']]);
    await press('Escape');
    assert.equal(await placing(), false);
    return page.close();
  }
  await wait(50);
  assert.equal(await page.locator('.pv kbd').isVisible(), true);
  const mouse = async (ms, during) => {
    await page.mouse.down();
    await during?.();
    await wait(ms);
    await page.mouse.up();
  };
  await mouse(1100);
  assert.deepEqual(await log(), []);
  await page.evaluate(() => { window.__posters.state.locked = document.body; });
  for (const key of ['e', 'Enter', 'Space', '9']) {
    await page.keyboard.down(key);
    await wait(1000);
    await page.keyboard.up(key);
  }
  await mouse(300);
  await mouse(650);
  assert.deepEqual(await log(), []);
  await mouse(1100, () => page.evaluate(() => { window.__posters.state.locked = null; document.dispatchEvent(new Event('pointerlockchange')); }));
  await page.evaluate(() => { window.__posters.state.locked = document.body; });
  await mouse(1100, () => page.evaluate(() => dispatchEvent(new Event('blur'))));
  await mouse(1100, () => set({ valid: false }));
  await set({ valid: true });
  await wait(50);
  assert.deepEqual(await log(), []);
  await mouse(1100);
  assert.deepEqual(await log(), [['pin']]);
  await set({ chat: true });
  await wait(50);
  assert.equal(await page.locator('.pv kbd').isVisible(), false);
  await set({ chat: false, busy: true });
  await wait(100);
  assert.equal(await placing(), false);
  await mouse(1100);
  assert.deepEqual(await log(), []);
  await page.close();
}

try {
  for (const touch of [false, true]) {
    await app(touch);
    await editor(touch);
    await view(touch);
    await place(touch);
  }
  assert.deepEqual(errors, []);
  console.log('poster keys ok: app, editor, close-up and placing on desktop and touch');
} finally {
  await browser.close();
}
