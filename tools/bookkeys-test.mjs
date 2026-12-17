import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];
async function mount(target, width = 1280, height = 800) {
  const mobile = width < 500;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2.625 : 1 });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world|chunks|tileload)\.js$|terrain\.bin$|\/(lots|campus)\.json$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=' + target);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    Object.assign(window, await import('../src/core/escape.js'));
    window.K = (await import('../src/core/bindings.js')).bindings;
    window.book = window.notebook?.nb || window.guide.g;
    book.keys.chat = document.body.appendChild(document.createElement('div'));
    if (window.notebook) {
      const { opensChat } = await import('../src/core/chatkey.js');
      const { held } = window.notebook;
      book.cueOwner = () => !book.keys.chat.classList.contains('open') && (held.free ? held.esc : WORLD_ESC);
      held.register({ id: 'other', root: document.createElement('div'), free: true });
      addEventListener('keydown', (e) => {
        if (opensChat(e, true)) return e.stopImmediatePropagation();
        if (e.target.matches?.('input, textarea, select')) return;
        if (held.active) {
          const used = held.keydown(e);
          if (used || e.code === 'Tab') e.preventDefault();
          if (used || !held.free) return e.stopImmediatePropagation();
        }
        if (K.is(e, 'handbook') && book.openKey(e)) book.onCue();
        if (K.is(e, 'book')) held.open('inventory');
      }, true);
    }
    window.cover = () => popEsc(cover);
    window.sync = () => book.open && book.keys.sync();
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter((a) => a.animationName === 'nb-in').map((a) => a.finished));
  });
  assert.deepEqual(errors, []);
  return page;
}

const settled = (page) => page.waitForFunction(() => !book.turning);
async function putAwayDuringEntrance() {
  const page = await mount('notebook&arg=new@0&pick=cue', 800, 450);
  await page.evaluate(async () => {
    const { Inventory } = await import('/src/ui/inventory/inventory.js');
    const { held } = notebook;
    held.ctx.avatar = { attachToHands() {}, detachFromHands() {} };
    held.objs.get('notebook').onOpen = () => book.show(true, held.esc);
    const inv = new Inventory({ close: () => held.close(), escOwner: held.esc, tools: () => [{ id: 'notebook', name: 'Notebook', verb: 'Open' }] });
    held.register({ id: 'inventory', key: 'book', root: inv.root, onOpen: () => inv.show(true), onClose: () => inv.show(false) });
    window.press = (code, props = {}) => {
      for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true, ...props }));
    };
    press('KeyJ');
    press('KeyJ');
    if (held.active) throw Error('A fresh J must cancel the pickup before the first frame');
    press('KeyJ');
  });
  for (const tab of await page.locator('[data-sec]').all()) {
    await tab.evaluate((b) => { notebook.held.update(0.05); b.click(); });
    await settled(page);
  }
  const state = await page.evaluate(() => {
    const { held } = notebook;
    held.update(0.05);
    const before = [book.pages[book.page].key, held.active, getComputedStyle(book.root).opacity, ownsEsc(held.esc), document.activeElement === document.body];
    press('KeyJ', { repeat: true });
    press('KeyJ', { isComposing: true });
    press('KeyJ', { ctrlKey: true });
    book.keys.chat.classList.add('open');
    press('KeyJ');
    book.keys.chat.classList.remove('open');
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    press('KeyJ');
    field.remove();
    pushEsc(cover);
    press('KeyJ');
    popEsc(cover);
    const guarded = held.active;
    press('KeyJ');
    const closed = held.active;
    press('KeyI');
    return { before, guarded, closed, active: held.active };
  });
  assert.deepEqual(state, { before: ['quests', 'notebook', '0', true, true], guarded: 'notebook', closed: null, active: 'inventory' });
  await page.locator('.inv-tabs [data-tab="tools"]').evaluate((b) => b.click());
  assert.equal(await page.locator('#inventory:not([hidden]) [data-key="tool:notebook"]').count(), 1);
  await page.close();
}

async function desktop() {
  const page = await mount('notebook&arg=mastery@0');
  const key = (k) => page.keyboard.press(k);
  const selected = () => page.evaluate(() => book.quests.selected);
  const focus = () => page.evaluate(() => ({ ...document.activeElement.dataset }));
  const quest = page.locator('[data-quest]');
  assert.equal(await quest.getAttribute('data-keycap'), 'G');
  await page.evaluate(() => { book.keys.chat.classList.add('open'); sync(); });
  await key('g');
  await key('j');
  assert.equal(await selected(), 'homecoming');
  assert.equal(await quest.getAttribute('data-keycap'), null);
  await page.evaluate(() => { book.keys.chat.classList.remove('open'); sync(); });
  for (const enter of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(enter);
    await quest.focus();
    await page.keyboard.down(enter);
    await page.keyboard.up(enter);
    assert.equal(await selected(), 'homecoming');
    await key(enter);
    assert.equal(await selected(), null);
    await key(enter);
    assert.equal(await selected(), 'homecoming');
    await quest.evaluate((el) => el.blur());
  }
  await page.keyboard.down('g');
  await page.keyboard.down('g');
  await page.keyboard.up('g');
  assert.equal(await selected(), null);
  await key('g');
  await key('ArrowUp');
  assert.equal((await focus()).quest, 'homecoming');
  await page.evaluate(() => book.quests.update({ state: 'picked', to: 'totem' }));
  assert.match(await page.locator('.nb-quest').textContent(), /Hand over/);
  assert.equal((await focus()).quest, 'homecoming');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await selected(), null);
  await key('Space');
  assert.equal(await selected(), 'homecoming');
  await page.evaluate(() => {
    const q = book.quests;
    q.catalog = { ...q.catalog, extra: { ...q.catalog.homecoming, id: 'extra' } };
    q.load([{ id: 'extra', step: 1 }, { id: 'homecoming', step: 2 }], 'capture');
  });
  assert.equal((await focus()).quest, 'homecoming');
  assert.equal(await page.locator('[data-quest][data-keycap]').count(), 0);
  await key('ArrowUp');
  await key('Space');
  assert.equal(await selected(), 'extra');
  await page.evaluate(() => book.quests.load([{ id: 'homecoming', step: 2 }], 'capture'));
  await key('Space');
  assert.equal(await selected(), 'extra');
  await page.evaluate(() => { pushEsc(cover); sync(); });
  assert.equal(await quest.getAttribute('data-keycap'), null);
  for (const k of ['g', 'd', '2', 'j']) await key(k);
  assert.deepEqual(await page.evaluate(() => [book.open, book.page, book.quests.selected]), [true, 0, 'extra']);
  await key('Escape');
  await page.evaluate(() => { sync(); K.set('track', 0, 'KeyY'); });
  assert.equal(await quest.getAttribute('data-keycap'), 'Y');
  await quest.evaluate((el) => { el.disabled = true; book.keys.refresh(); });
  await key('y');
  assert.equal(await quest.getAttribute('data-keycap'), null);
  await quest.evaluate((el) => { el.disabled = false; book.keys.refresh(); });
  await page.evaluate(() => {
    document.hasFocus = () => false;
    sync();
  });
  await key('y');
  assert.equal(await page.locator('.nb-hint kbd').count(), 0);
  await page.evaluate(() => { delete document.hasFocus; sync(); });
  await key('g');
  await key('Control+y');
  await page.evaluate(() => {
    for (const options of [{ isComposing: true }, { repeat: true }, { altKey: true }]) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyY', bubbles: true, ...options }));
    }
    const e = new KeyboardEvent('keydown', { code: 'KeyY', bubbles: true, cancelable: true });
    e.preventDefault();
    document.body.dispatchEvent(e);
    for (const tag of ['input', 'textarea', 'select', 'div']) {
      const el = document.createElement(tag);
      if (tag === 'div') el.contentEditable = 'true';
      document.body.append(el);
      el.focus();
      el.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyY', bubbles: true }));
      el.remove();
    }
    sync();
  });
  assert.equal(await selected(), 'extra');
  await key('y');
  assert.equal(await selected(), 'homecoming');
  await page.evaluate(() => K.set('track', 0, 'KeyT'));
  assert.equal(await quest.getAttribute('data-keycap'), null);
  await page.evaluate(() => K.set('track', 0, 'KeyD'));
  assert.equal(await quest.getAttribute('data-keycap'), null);
  await page.evaluate(() => { K.reset(); book.quests.load([], 'capture'); });
  assert.equal(await quest.count(), 0);
  await key('ArrowDown');
  assert.equal((await focus()).go, 'a:fishing');
  await key('Space');
  await key('3');
  await settled(page);
  assert.equal(await page.evaluate(() => book.pages[book.page].key), 'a:fishing');
  await key('2');
  await settled(page);
  assert.equal(await page.locator('.nb-stamp:not([data-go])[data-keycap]').count(), 0);
  await key('ArrowDown');
  assert.match((await focus()).item, /^stamp:/);
  await key('Space');
  await settled(page);
  assert.equal(await page.evaluate(() => book.pages[book.page].key), 'a:fishing');
  await key('3');
  await settled(page);
  await key('ArrowDown');
  await key('PageDown');
  assert.equal(await page.locator(':focus').textContent(), '011');
  const species = await focus();
  await page.evaluate(() => book.setPhotos([], {}));
  assert.equal((await focus()).item, species.item);
  await key('Space');
  await settled(page);
  assert.equal(await page.evaluate((id) => book.pages.slice(book.page, book.page + 2).some((p) => p.key === id), species.go), true);
  await key('ArrowDown');
  const finish = (await focus()).finish;
  assert.ok(finish);
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.equal((await focus()).finish, finish);
  assert.equal(await page.locator('button[data-finish].on').getAttribute('data-finish'), finish);
  await key('Space');
  assert.equal(await page.locator('button[data-finish].on').count(), 0);
  await key('3');
  await settled(page);
  for (let i = 0; i < 10 && !(await focus()).item?.startsWith('fungi:'); i++) await key('ArrowUp');
  const fungus = await focus();
  assert.match(fungus.item, /^fungi:/);
  await key('Space');
  await settled(page);
  assert.equal(await page.evaluate((id) => book.pages.slice(book.page, book.page + 2).some((p) => p.key === id), fungus.go), true);
  await key('4');
  await settled(page);
  assert.doesNotMatch(await page.locator('.nb-hint').textContent(), /select|next/);
  await key('5');
  await settled(page);
  await key('j');
  assert.ok(await page.locator('#notebook').isHidden());
  assert.equal(await page.locator('#nb-cue kbd').textContent(), 'J');
  await page.evaluate(() => { pushEsc(cover); book.cueSync(); });
  assert.equal(await page.locator('#nb-cue kbd').textContent(), 'J', 'a world Esc holder (a rod, a find card) keeps the J chip');
  await key('j');
  assert.ok(await page.locator('#notebook').isVisible(), 'a world Esc holder (a rod, a find card) keeps J');
  await page.evaluate(() => { notebook.held.close(); popEsc(cover); notebook.held.open('other'); book.cueSync(); });
  await key('j');
  assert.ok(await page.locator('#notebook').isVisible());
  await page.waitForFunction(() => book.root.checkVisibility({ opacityProperty: true }));
  await key('j');
  await page.evaluate(() => K.set('handbook', 0, 'KeyW'));
  assert.ok(await page.locator('#nb-cue kbd').isHidden());
  await key('w');
  assert.ok(await page.locator('#notebook').isHidden());
  await page.evaluate(() => K.set('handbook', 0, null));
  assert.ok(await page.locator('#nb-cue kbd').isHidden());
  await page.evaluate(() => K.set('handbook', 0, 'MouseBack'));
  assert.equal(await page.locator('#nb-cue kbd').textContent(), 'Mouse 4');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'MouseBack' })));
  assert.ok(await page.locator('#notebook').isVisible());
  await key('Escape');
  assert.ok(await page.locator('#notebook').isHidden());
  await page.close();
}

async function guide() {
  const page = await mount('fieldguide&arg=spanish');
  const hint = page.locator('.nb-hint');
  await page.evaluate(() => {
    book.records = { big: { id: 'coho', kg: 6, name: 'Sam' } };
    book.render();
    K.set('right', 0, 'KeyX');
    K.set('left', 0, null);
    K.set('left', 1, null);
  });
  assert.match(await hint.textContent(), /X next/);
  await page.keyboard.press('d');
  assert.equal(await page.evaluate(() => book.page), 0);
  await page.keyboard.down('x');
  await settled(page);
  await page.keyboard.down('x');
  await page.keyboard.up('x');
  assert.equal(await page.evaluate(() => book.page), 2);
  await page.keyboard.press('ArrowLeft');
  await settled(page);
  assert.match(await page.locator('.fg-recs').textContent(), /Sam/);
  await page.evaluate(() => { pushEsc(cover); sync(); });
  await page.keyboard.press('e');
  assert.equal(await page.evaluate(() => book.open), true);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { K.set('interact', 0, 'KeyV'); });
  await page.keyboard.press('e');
  assert.equal(await page.evaluate(() => book.open), true);
  await page.keyboard.press('v');
  assert.equal(await page.evaluate(() => book.open), false);
  await page.close();
}

try {
  await putAwayDuringEntrance();
  await desktop();
  await guide();
  for (const [width, height] of [[412, 915], [360, 740]]) {
    for (const target of ['notebook&arg=quests@quests', 'fieldguide&arg=spanish']) {
      const page = await mount(target, width, height);
      assert.equal(await page.locator('[data-keycap], .nb-hint kbd, #nb-cue kbd:visible').count(), 0);
      if (target.startsWith('notebook')) {
        await page.tap('[data-quest]');
        assert.equal(await page.evaluate(() => book.quests.selected), null);
        const hardwareJ = () => page.evaluate(() => {
          for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyJ', key: 'j', bubbles: true }));
        });
        await hardwareJ();
        assert.ok(await page.locator('#notebook').isHidden(), 'J puts away the notebook on a touch device with a keyboard');
        await hardwareJ();
        assert.ok(await page.locator('#notebook').isVisible(), 'J opens the notebook on a touch device with a keyboard');
        await page.keyboard.press('3');
        await settled(page);
        assert.equal(await page.evaluate(() => book.pages[book.page].key), 'dex');
        assert.equal(await page.locator('[data-keycap], .nb-hint kbd').count(), 0);
      }
      await page.tap('.nb-turn.next');
      await settled(page);
      assert.ok(await page.evaluate(() => book.page > 0));
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('bookkeys-test: notebook, live quests, stamps, index jumps, finishes, guide, guards and both touch sizes passed');
} finally {
  await browser.close();
}
