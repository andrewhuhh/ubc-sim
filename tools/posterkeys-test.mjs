// Poster shortcuts in isolated Chromium (tools/capture-posterkeys.js): the Posters app through the phone's dispatcher,
// the editor's own key owner, the close-up bar and the placement hold, on desktop and touch. Every server call is a log.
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
    window.__posters.phone?.syncShortcuts(window.__posters.held.esc);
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
  const { page, log, caps, press } = await open('app', touch);
  const ids = () => page.evaluate(() => [...document.querySelectorAll('[data-draft]')].map((d) => d.dataset.draft));
  const selected = () => page.evaluate(() => document.querySelector('.ph-posters-draft.on')?.dataset.draft ?? null);
  const all = await ids();
  assert.equal(all.length, 5);
  const layout = () => page.evaluate(() => [...document.querySelectorAll('.ph-pst-act')].map((a) => {
    const r = a.getBoundingClientRect(), t = a.querySelector('span').getBoundingClientRect(), o = a.closest('.ph-posters-draft').getBoundingClientRect();
    return [Math.round(r.height), t.top >= r.top && t.bottom <= Math.min(r.bottom, o.bottom - 2)];
  }));
  const rest = await layout();
  assert.ok(rest.every(([, inside]) => inside));
  if (touch) {
    assert.equal(await page.locator('[data-keycap], .ph-pst-steps').count(), 0);
    for (const key of ['1', '2', '3', '9', 'PageDown']) await press(key);
    assert.deepEqual(await log(), []);
    await page.tap('[data-draft] [data-act="edit"]');
    await wait(50);
    await page.tap('[data-draft]:nth-child(2) [data-act="arm"]');
    assert.equal(await page.locator('[data-act="delete"]').count(), 1);
    await page.tap('[data-act="delete"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-draft]').length === 4);
    assert.deepEqual(await log(), [['close'], ['edit', all[0]], ['open']]);
    return page.close();
  }
  assert.deepEqual(await caps('.ph-posters [data-phone-key]'), ['3', 'PgUp', 'PgDn', '1', '2', '9']);
  assert.equal(await selected(), all[0]);
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await page.locator('[data-act="new"]').focus();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.evaluate(() => document.activeElement.blur());
  }
  assert.deepEqual(await log(), []);
  await page.evaluate(() => world.splice(0));
  for (const key of ['w', 'e', 'Tab', '5', '6']) await press(key);
  assert.deepEqual(await page.evaluate(() => world.splice(0)), ['KeyW', 'KeyE', 'Tab', 'Digit5', 'Digit6']);
  await page.evaluate(() => document.activeElement.blur());
  await press('1');
  await wait(50);
  assert.deepEqual(await log(), [['close'], ['edit', all[0]], ['open']]);
  await press('3');
  await wait(50);
  assert.deepEqual(await log(), [['close'], ['edit', null], ['open']]);
  await press('PageDown');
  assert.equal(await selected(), all[1]);
  assert.deepEqual(await layout(), rest);
  assert.deepEqual(await caps('[data-draft] [data-phone-key]'), ['1', '2', '9']);
  assert.equal(await page.locator('[data-draft]:nth-child(2) [data-keycap]').count(), 3);
  await press('PageUp');
  await press('PageUp');
  assert.equal(await selected(), all[4]);
  await press('PageDown');
  await press('PageDown');
  assert.equal(await selected(), all[1]);
  await page.evaluate(async (id) => {
    const { saveDraft, listDrafts } = await import('/src/ui/posters/drafts.js');
    const d = (await listDrafts('guest')).find((x) => x.id === id);
    await saveDraft('guest', d);
    window.__posters.phone.apps.get('posters').onOpen();
  }, all[1]);
  await page.waitForFunction((id) => document.querySelector('[data-draft]')?.dataset.draft === id, all[1]);
  assert.equal(await selected(), all[1]);
  const order = await ids();
  await press('2');
  assert.deepEqual(await log(), [['close'], ['place', all[1]]]);
  await page.keyboard.down('9');
  assert.equal(await page.locator('.ph-posters-draft.on [data-act="delete"]').count(), 1);
  assert.deepEqual(await layout(), rest);
  assert.deepEqual(await caps('[data-draft] [data-phone-key]'), ['1', '2', '9']);
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  await wait(50);
  assert.equal((await ids()).length, 5);
  await press('PageDown');
  assert.equal(await page.locator('[data-act="delete"]').count(), 0);
  assert.equal(await selected(), order[1]);
  await press('PageUp');
  await press('9');
  await press('9');
  await page.waitForFunction(() => document.querySelectorAll('[data-draft]').length === 4);
  assert.deepEqual(await ids(), order.slice(1));
  assert.equal(await selected(), order[1]);
  await page.evaluate(() => {
    const { phone, state } = window.__posters;
    state.why = 'email_required';
    phone.apps.get('posters').onOpen();
  });
  await page.waitForSelector('[data-act="email"][data-keycap]');
  assert.deepEqual(await caps('.ph-posters [data-phone-key]'), ['4', '3', 'PgUp', 'PgDn', '1', '9']);
  await press('2');
  await page.evaluate(() => { window.__posters.phone.body.scrollTop = 0; });
  await press('4');
  assert.deepEqual(await log(), [['app', 'settings', 'account']]);
  const dead = async (setup, undo) => {
    await page.evaluate(setup);
    assert.deepEqual(await caps('.ph-posters [data-phone-key]:not([data-act="email"])'), []);
    for (const key of ['1', '3', '9', 'PageDown']) await press(key);
    assert.equal(await page.locator('[data-act="delete"]').count(), 0);
    assert.deepEqual(await log(), []);
    await page.evaluate(undo);
  };
  await dead(() => window.__posters.phone.openTray(true), () => window.__posters.phone.openTray(false));
  await dead(async () => { const { pushEsc } = await import('/src/core/escape.js'); window.modal = () => true; pushEsc(window.modal); },
    async () => { const { popEsc } = await import('/src/core/escape.js'); popEsc(window.modal); });
  await dead(() => { window.__posters.phone.ctx.shortcutBusy = () => true; }, () => { window.__posters.phone.ctx.shortcutBusy = () => false; });
  await dead(async () => { const { bindings: K } = await import('/src/core/bindings.js'); K.context(() => ({ table: true })); }, async () => { const { bindings: K } = await import('/src/core/bindings.js'); K.context(() => ({})); });
  await dead(() => document.body.appendChild(document.createElement('input')).focus(), () => document.activeElement.remove());
  await page.evaluate(async () => {
    const { bindings: K } = await import('/src/core/bindings.js');
    K.set('weapon1', 0, 'BracketLeft');
    K.set('forward', 0, 'Digit3');
  });
  assert.deepEqual(await caps('.ph-posters [data-phone-key]'), ['4', 'Num 3', 'PgUp', 'PgDn', '[', '9']);
  await press('1');
  await press('3');
  assert.deepEqual(await log(), []);
  await press('BracketLeft');
  await wait(50);
  assert.deepEqual(await log(), [['close'], ['edit', order[1]], ['open']]);
  await page.close();
}

async function editor(touch) {
  const { page, log, caps, press } = await open('editor', touch);
  const tool = () => page.evaluate(() => document.querySelector('.pe-tool.on').getAttribute('aria-label'));
  const ink = () => page.evaluate(() => [...document.querySelectorAll('.pe-palette .pe-swatch')].findIndex((b) => b.classList.contains('on')));
  const stroke = (hex) => page.evaluate((hex) => {
    const pe = document.querySelector('.pe'), canvas = pe.querySelector('canvas');
    if (hex) {
      const h = pe.querySelector('.pe-hex');
      h.value = hex;
      h.dispatchEvent(new Event('input', { bubbles: true }));
    }
    canvas.setPointerCapture = () => {};
    const r = canvas.getBoundingClientRect(), at = (x) => ({ pointerId: 7, isPrimary: true, button: 0, bubbles: true, clientX: r.left + x, clientY: r.top + 60 });
    canvas.dispatchEvent(new PointerEvent('pointerdown', at(40)));
    canvas.dispatchEvent(new PointerEvent('pointermove', at(120)));
    canvas.dispatchEvent(new PointerEvent('pointerup', at(120)));
  }, hex);
  if (touch) {
    assert.equal(await page.locator('.pe [data-keycap], .pe-esc').count(), 0);
    for (const key of ['e', '4', 'a', '9']) await press(key);
    assert.equal(await tool(), 'Brush');
    assert.equal(await ink(), 0);
    assert.equal(await page.locator('.pe-text').count(), 0);
    await page.tap('.pe-tool + .pe-tool');
    assert.equal(await tool(), 'Eraser');
    await stroke();
    await press('Control+z');
    assert.equal(await page.locator('.pe-undo').isDisabled(), true);
    await page.tap('.pe-close');
    await wait(50);
    assert.deepEqual(await log(), [['closed', false]]);
    return page.close();
  }
  const visible = async () => (await wait(50), caps('.pe button'));
  assert.deepEqual(await visible(), ['B', 'E', 'A', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.equal(await page.locator('.pe-esc').isVisible(), true);
  await press('e');
  assert.equal(await tool(), 'Eraser');
  await press('b');
  assert.equal(await tool(), 'Brush');
  await press('4');
  assert.equal(await ink(), 3);
  for (const key of ['Shift+E', 'Control+e', 'Alt+e', 'Meta+e', 't', 'Enter', 'Slash']) await press(key);
  assert.equal(await tool(), 'Brush');
  await page.keyboard.down('Enter');
  await page.locator('.pe-tool + .pe-tool').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await tool(), 'Brush');
  await page.locator('.pe-tool + .pe-tool').focus();
  await press('2');
  assert.equal(await ink(), 1);
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => world.splice(0));
  await stroke();
  assert.deepEqual(await visible(), ['B', 'E', 'A', 'Z', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S']);
  await page.keyboard.down('z');
  await page.keyboard.down('z');
  await page.keyboard.up('z');
  assert.equal(await page.locator('.pe-undo').isDisabled(), true);
  await stroke();
  await press('Control+z');
  assert.equal(await page.locator('.pe-undo').isDisabled(), true);
  await press('a');
  assert.equal(await page.locator('.pe-text').count(), 1);
  assert.deepEqual(await visible(), []);
  assert.equal(await page.locator('.pe-esc').isVisible(), false);
  await page.keyboard.type('b9ez');
  assert.equal(await page.locator('.pe-text textarea').inputValue(), 'b9ez');
  assert.equal(await tool(), 'Brush');
  assert.equal(await page.locator('.pe-picker').isHidden(), true);
  await press('Escape');
  await wait(50);
  assert.deepEqual(await caps('.pe-text button'), ['X']);
  await press('x');
  assert.equal(await page.locator('.pe-text').count(), 0);
  await stroke('#2f6fd6');
  await stroke('#b83b2b');
  await press('9');
  await wait(50);
  assert.equal(await page.locator('.pe-picker').isVisible(), true);
  assert.equal(await page.locator('.pe-esc').isVisible(), false);
  assert.deepEqual(await caps('.pe-recent button'), [']']);
  await press('BracketRight');
  assert.equal(await page.locator('.pe-hex').inputValue(), '#2f6fd6');
  assert.deepEqual(await caps('.pe-recent button'), ['[']);
  await press('BracketLeft');
  assert.equal(await page.locator('.pe-hex').inputValue(), '#b83b2b');
  await page.locator('.pe-hex').focus();
  await page.keyboard.type('1');
  assert.deepEqual(await visible(), []);
  await press('Escape');
  await press('Escape');
  assert.equal(await page.locator('.pe-picker').isHidden(), true);
  assert.equal(await page.locator('.pe').count(), 1);
  await press('9');
  await press('9');
  assert.equal(await page.locator('.pe-picker').isHidden(), true);
  await page.locator('.pe-size').focus();
  await press('ArrowRight');
  await press('e');
  assert.equal(await tool(), 'Brush');
  assert.equal(await page.locator('.pe-size').inputValue(), '11');
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(async () => { const { pushEsc } = await import('/src/core/escape.js'); window.modal = () => true; pushEsc(window.modal); });
  await wait(50);
  assert.deepEqual(await visible(), []);
  await press('e');
  assert.equal(await tool(), 'Brush');
  await page.evaluate(async () => { const { popEsc } = await import('/src/core/escape.js'); popEsc(window.modal); document.hasFocus = () => false; });
  await wait(50);
  assert.deepEqual(await visible(), []);
  await press('e');
  assert.equal(await tool(), 'Brush');
  await page.evaluate(() => { delete document.hasFocus; });
  await wait(50);
  await page.evaluate(async () => { const { bindings: K } = await import('/src/core/bindings.js'); K.set('chat', 0, 'KeyE'); });
  assert.equal(await page.locator('.pe-tool + .pe-tool').getAttribute('data-keycap'), null);
  await press('e');
  assert.equal(await tool(), 'Brush');
  assert.deepEqual(await page.evaluate(() => world.splice(0)), []);
  assert.deepEqual(await log(), []);
  await page.keyboard.down('s');
  await page.keyboard.down('s');
  await page.keyboard.up('s');
  await page.waitForFunction(() => window.__posters.log.length);
  assert.deepEqual(await log(), [['closed', true]]);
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
