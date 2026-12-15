import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { apply } from '../src/economy/actions.js';
import { seeded } from '../src/activities/fishing/fishloot.js';

const browser = await chromium.launch();
const errors = [];

async function mount(width = 1280, height = 800, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2.625 : 1, reducedMotion: 'reduce' });
  const opens = [];
  const rand = seeded(47);
  let state;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path === '/api/econ') {
      const { acts } = req.postDataJSON();
      opens.push(...acts);
      const results = acts.map((a) => ({ n: a.n, ...apply(state, a, { now: Date.now(), server: true, rand }) }));
      return route.fulfill({ json: { results, seen: acts.at(-1)?.n, sections: { test: { keys: state } } } });
    }
    if (/^\/(api\/|src\/main\.js|src\/world\/world\.js|data\/(world\/|campus|lots|terrain))/.test(path)) {
      errors.push(path);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)) });
  });
  await page.goto('http://localhost/tools/capture.html?ui=parcels&arg=keys&touch=' + Number(touch));
  await page.waitForFunction(() => window.capture);
  assert.equal(await page.evaluate(() => window.capture.ok), true, await page.evaluate(() => window.capture.error));
  state = await page.evaluate(async () => {
    const [THREE, { Held }, { bindings: K }, { account }, { owner }, { economy }] = await Promise.all([
      import('three'), import('/src/player/held.js'), import('/src/core/bindings.js'), import('/src/net/account.js'), import('/src/net/saves.js'), import('/src/net/ledger.js'),
    ]);
    account.online = true;
    owner.start();
    K.context(() => ({}));
    window.K = K;
    const avatar = { root: new THREE.Group(), body: new THREE.Group(), attachToHands() {} };
    const held = new Held({ avatar, player: {}, blocked: () => false, lock() {}, release() {} });
    const p = window.parcels;
    Object.assign(p.ctx, { avatar, chat: { system() {} }, shop: () => window.shopping = true, tryOn() {}, endTryOn: (kept) => window.kept = kept });
    held.register({ id: 'parcels', key: 'parcels', root: p.root, onKey: (e) => p.onKey(e, held.esc), onEsc: () => p.onEsc(), onOpen: () => p.show(true), onClose: () => p.show(false) });
    held.open('parcels');
    held.update(1);
    held.update(1);
    addEventListener('keydown', (e) => {
      if (!held.active || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (held.keydown(e)) e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.leaks = [];
    addEventListener('keydown', (e) => window.leaks.push(e.code));
    return economy();
  });
  await page.waitForFunction(() => !parcels.priming);
  await page.waitForLoadState('networkidle');
  return { page, opens, press: (key) => page.keyboard.press(key) };
}

async function choices(page, kind, first, total) {
  const list = page.locator('[data-' + kind + ']');
  const head = await list.first().getAttribute('data-' + kind);
  await page.evaluate((kind) => {
    window.picks = [];
    parcels.root.addEventListener('click', window.record = (e) => {
      const id = e.target.closest('button')?.dataset[kind];
      if (!id) return;
      e.stopImmediatePropagation();
      picks.push(id);
    }, true);
  }, kind);
  const ids = [];
  for (let i = 0; i < total; i += 3) {
    const group = await list.evaluateAll((els, kind) => els.map((el) => el.dataset[kind]), kind);
    assert.equal(group.length, Math.min(3, total - i));
    ids.push(...group);
    for (const key of [first, '2', '3']) await page.keyboard.press(key);
    await page.keyboard.press('4');
  }
  assert.equal(new Set(ids).size, total);
  assert.equal(await list.first().getAttribute('data-' + kind), head);
  assert.deepEqual(await page.evaluate(() => {
    parcels.root.removeEventListener('click', window.record, true);
    return picks;
  }), ids);
}

async function reveal(page) {
  await page.waitForFunction(() => parcels.local?.got);
  await page.evaluate(() => { for (let i = 0; i < 100 && parcels.local.phase !== 'reveal'; i++) parcels.update(0.15); });
  assert.equal(await page.evaluate(() => parcels.local.phase), 'reveal');
}

try {
  const { page, opens, press } = await mount();
  const selected = () => page.evaluate(() => parcels.sel);
  const ready = () => page.evaluate(() => parcels.ready?.box);
  const cap = (selector) => page.locator(selector).getAttribute('data-keycap');
  const boxes = new Set();
  for (let i = 0; i < 7; i++) {
    for (const id of await page.locator('[data-box]').evaluateAll((els) => els.map((el) => el.dataset.box))) boxes.add(id);
    await press('4');
  }
  assert.equal(boxes.size, 21);
  for (const enter of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(enter);
    await page.locator('[data-box="harvest-reserve"]').focus();
    await page.keyboard.down(enter);
    await page.keyboard.up(enter);
    assert.equal(await selected(), 'tidewater-reserve');
    await press(enter);
    assert.equal(await selected(), 'harvest-reserve');
    await press('1');
  }
  await press('1');
  await press('5');
  assert.ok(await page.evaluate(() => window.shopping));
  await press('2');
  assert.equal(await selected(), 'harvest-reserve');
  await press('a');
  assert.equal(await selected(), 'tidewater-reserve');
  await page.keyboard.down('e');
  await page.keyboard.down('e');
  assert.equal(await ready(), 'tidewater-reserve');
  await page.keyboard.up('e');
  await press('9');
  await press('Escape');
  assert.equal(await ready(), undefined);
  await page.evaluate(async () => {
    const { pushEsc } = await import('/src/core/escape.js');
    pushEsc(window.modal = () => {});
  });
  await press('9');
  await press('e');
  assert.equal(await ready(), undefined);
  await page.evaluate(async () => {
    (await import('/src/core/escape.js')).popEsc(window.modal);
    parcels.ctx.chat.isOpen = true;
  });
  await press('9');
  await page.evaluate(() => {
    parcels.ctx.chat.isOpen = false;
    document.body.append(Object.assign(document.createElement('div'), { contentEditable: 'true' }));
    document.body.lastChild.focus();
  });
  await press('9');
  await page.evaluate(() => document.querySelector('[contenteditable]').remove());
  assert.equal(await page.evaluate(() => parcels.busy), false);
  assert.equal(opens.length, 0);
  await page.evaluate(() => { K.set('weapon1', 0, 'Digit4'); K.set('weapon2', 0, 'Digit9'); });
  assert.equal(await cap('.pc-shelf .pc-page'), 'Num 4');
  assert.equal(await cap('[data-act="many"]'), 'Num 9');
  await press('9');
  assert.equal(await selected(), 'harvest-reserve');
  await press('4');
  assert.equal(await selected(), 'tidewater-reserve');
  await page.evaluate(() => K.reset());
  await page.locator('[data-act="many"]').evaluate((b) => b.disabled = true);
  await press('9');
  assert.equal(await page.evaluate(() => parcels.busy), false);
  await page.locator('[data-act="many"]').evaluate((b) => b.disabled = false);
  await page.keyboard.down('9');
  await page.keyboard.down('9');
  await page.keyboard.up('9');
  await page.waitForFunction(() => parcels.many?.got);
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.equal(await page.evaluate(() => parcels.many.phase), 'done');
  assert.equal(opens.length, 10);
  assert.equal(new Set(opens.map((a) => a.u)).size, 10);
  await choices(page, 'many', 'e', 20);
  assert.equal(opens.length, 10);
  await press('4');
  const next = await page.locator('[data-many]').nth(1).getAttribute('data-many');
  await press('2');
  await page.waitForFunction(() => parcels.many?.got?.length === 1);
  assert.equal(await page.evaluate(() => parcels.many.box), next);
  await press('e');
  await press('Escape');
  assert.equal(opens.length, 11);
  assert.equal(await page.evaluate(() => parcels.busy), false);
  await press('1');
  await press('e');
  await press('Space');
  await reveal(page);
  await press('e');
  assert.ok(await page.locator('.pc-stage').isVisible());
  await press('5');
  const other = await page.locator('[data-next]').nth(1).getAttribute('data-next');
  await press('2');
  assert.equal(await ready(), other);
  assert.equal(await page.evaluate(() => window.kept), false);
  await press('Escape');
  assert.equal(opens.length, 12);
  await page.evaluate(() => K.set('interact', 0, 'KeyB'));
  assert.equal(await cap('[data-act="open"]'), 'B');
  await press('e');
  assert.equal(await ready(), undefined);
  await press('b');
  assert.equal(await ready(), other);
  await press('b');
  await reveal(page);
  await press('b');
  await press('b');
  await press('Space');
  assert.ok(await ready());
  assert.equal(await page.evaluate(() => window.kept), true);
  await press('Escape');
  assert.equal(opens.length, 13);
  assert.ok(opens.every((a) => a.t === 'open'));
  assert.deepEqual(await page.evaluate(() => window.leaks), []);
  await press('Escape');
  assert.equal(await page.locator('#parcels').isVisible(), false);
  await page.close();
  const single = await mount();
  await single.press('2');
  await single.press('e');
  await single.press('e');
  await reveal(single.page);
  await choices(single.page, 'next', 'Space', 20);
  assert.equal(single.opens.length, 1);
  await single.page.close();
  for (const [width, height] of [[412, 915], [360, 740]]) {
    const { page, opens } = await mount(width, height, true);
    await page.addStyleTag({ content: ':root { --ui-safe-t: 40px; --ui-safe-b: 24px; }' });
    assert.equal(await page.locator('[data-box]').count(), 21);
    assert.equal(await page.locator('.pc-page, #parcels kbd, #parcels [data-keycap]').count(), 0);
    await page.locator('[data-act="open"]').tap();
    await page.locator('.pc-back').tap();
    assert.equal(opens.length, 0);
    await page.locator('[data-act="many"]').tap();
    await page.locator('[data-skip]').tap();
    await page.locator('[data-done]').tap();
    assert.equal(opens.length, 10);
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('parcelkeys-test: ok');
} finally {
  await browser.close();
}
