// The Notebook's J and HUD button and the desktop Inventory button, through main.js's own key and click wiring (its held
// capture listener, its world keydown listener, handbook.onCue, handbook.cueOwner and the #inv-btn click, read from
// src/main.js as text and run against stand-ins) over the real Notebook, Held, bindings, Esc stack, FindCard, kit dialog
// and index.html HUD (tools/capture.js `journalhud`). Proves: J and its chip survive world Esc holders (a find card, a rod
// out), a focused HUD button and a reload; a non-free held object, a modal dialog, chat, typing, a decor-mode J and
// repeats stop it; J and the button open at Quests while the Tools tile resumes and a new entry takes its page; the
// Inventory button opens the same Inventory as I, shows the live key and nothing when unbound; touch keeps its own row.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];

async function mount(context, query = '', arg = 'track') {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(world|chunks|tileload)\.js$|terrain\.bin$|\/(lots|campus)\.json$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/src/main.js' && route.request().resourceType() !== 'fetch') {
      errors.push('main.js imported');
      return route.abort();
    }
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=journalhud&arg=' + arg + query);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const E = await import('/src/core/escape.js');
    const { bindings: K, norm } = await import('/src/core/bindings.js');
    const { Held } = await import('/src/player/held.js');
    const { available } = await import('/src/ui/kit/shortcut.js');
    const { nb } = window.journalhud;
    const main = await fetch('/src/main.js').then((r) => r.text());
    const line = (start) => main.split('\n').find((l) => l.startsWith(start)) ?? (() => { throw Error('main.js has no line ' + start); })();
    const listener = (head) => {
      const at = main.indexOf(head);
      if (at < 0) throw Error('main.js has no listener ' + head);
      const from = main.lastIndexOf("addEventListener('keydown', ", at) + "addEventListener('keydown', ".length;
      return main.slice(from, main.indexOf('\n}', at) + 2);
    };
    const held = new Held({ player: {}, blocked: () => false, release() {}, lock() {} });
    held.ctx.avatar = { attachToHands() {}, detachFromHands() {}, wearPack() {} };
    nb.close = () => held.close();
    held.register({ id: 'notebook', prop: 'book', pose: 'read', root: nb.root, onKey: (e) => nb.onKey(e), onOpen: () => nb.show(true, held.esc), onClose: () => nb.show(false) });
    const inventory = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'inventory', hidden: true }));
    held.register({ id: 'inventory', key: 'book', root: inventory, onKey: () => false });
    held.register({ id: 'phone', key: 'phone', free: true, root: document.createElement('div'), onKey: () => false });
    const base = {
      $: (id) => document.getElementById(id), tracker: window.journalhud.tracker, available, K, norm, WORLD_ESC: E.WORLD_ESC, held, handbook: nb, state: 'play', phone: { app: null },
      P: {}, fishing: { busy: false }, jumpPressed: false, mp: { chat: { isOpen: false } }, busStops: { open: false }, knockcam: { active: false }, partyHud: null, keys: new Set(),
      openGuide() {}, openPhone() {}, openMap() {}, setState() {},
    };
    const S = new Proxy(base, { has: (t, k) => k in t || !(k in globalThis), get: (t, k) => (k === Symbol.unscopables ? undefined : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
    const run = (src) => new Function('S', 'with (S) { ' + src + ' }')(S);
    const fn = (src) => new Function('S', 'with (S) { return (' + src + '); }')(S);
    run(line('const isTyping = ').replace('const isTyping', 'isTyping'));
    run(line('handbook.onCue = '));
    run(line('handbook.cueOwner = '));
    run(line('tracker.onQuest = '));
    run(line('handbook.dock(tracker.quest)'));
    run(line("$('inv-btn').addEventListener('click'"));
    addEventListener('keydown', fn(listener("  if (isTyping(e) || !held.active || state !== 'play') return;")), true);
    addEventListener('keydown', fn(listener("  if (isTyping(e) || state !== 'play') return;\n  if (K.is(e, 'tips'))")));
    const frame = (n = 1) => { for (let i = 0; i < n; i++) { held.update(0.05); nb.update(0.05, true); } };
    window.T = { E, K, held, nb, base, frame };
    T.state = () => {
      frame();
      const cap = nb.cue.querySelector('kbd');
      const quests = nb.open && nb.pageAt(nb.pages.findIndex((p) => p.key === 'quests'));
      return { active: held.active, page: nb.open ? (nb.page === quests ? 'quests' : nb.pages[nb.page].key) : null, chip: cap.checkVisibility() ? cap.textContent : '' };
    };
    await document.fonts.ready;
  });
  return page;
}

const state = (page) => page.evaluate(() => T.state());
const settle = (page) => page.waitForFunction(() => !T.nb.turning);
const closeAll = (page) => page.evaluate(() => { T.held.close(); T.frame(); });
const fire = (page, code, props = {}) => page.evaluate(([code, props]) => {
  const target = document.activeElement === document.body ? window : document.activeElement;
  for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true, ...props }));
}, [code, props]);

async function desktop() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  let page = await mount(context);
  assert.deepEqual(await state(page), { active: null, page: null, chip: 'J' });
  assert.equal(await page.locator('#inv-btn kbd').textContent(), 'I');
  assert.equal(await page.evaluate(() => journalhud.measure().cue), 'quest-row', 'the Notebook button sits beside the quest under the waypoint');

  await page.keyboard.press('j');
  assert.deepEqual(await state(page), { active: 'notebook', page: 'quests', chip: '' });
  await page.evaluate(() => T.frame(10));
  await page.locator('#notebook [data-sec="specimens"]').click();
  await settle(page);
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null);
  await page.keyboard.press('j');
  assert.equal((await state(page)).page, 'quests', 'J reopens at Quests after another section');
  await page.evaluate(() => T.frame(10));
  await page.locator('#notebook [data-sec="feats"]').click();
  await settle(page);
  await closeAll(page);
  await page.locator('#nb-cue').click();
  assert.deepEqual(await state(page), { active: 'notebook', page: 'quests', chip: '' });
  await page.evaluate(() => T.frame(10));
  await page.locator('#notebook [data-sec="specimens"]').click();
  await settle(page);
  await page.evaluate(() => { T.held.close(); T.held.open('inventory'); T.held.swap('notebook'); });
  assert.notEqual((await state(page)).page, 'quests', 'the Tools tile resumes the last page');
  await closeAll(page);
  const fresh = () => page.evaluate(() => ({ unread: [...T.nb.data.unread], cue: T.nb.cue.classList.contains('on'), dots: [...document.querySelectorAll('#notebook [data-sec]')].filter((b) => !b.querySelector('.hud-dot').hidden).map((b) => b.dataset.sec) }));
  const found = await page.evaluate(() => { const p = T.nb.pages.find((x) => x.key.startsWith('a:')); T.nb.find(p.ids[0]); return { id: p.ids[0], key: T.nb.pages[T.nb.pageAt(T.nb.pages.indexOf(p))].key }; });
  await page.keyboard.press('j');
  assert.equal((await state(page)).page, 'quests', 'J opens at Quests with an unread entry');
  assert.deepEqual(await fresh(), { unread: [found.id], cue: true, dots: ['todo'] }, 'the unseen entry stays unread, marked on its tab');
  await closeAll(page);
  await page.locator('#nb-cue').click();
  assert.equal((await state(page)).page, 'quests', 'the Notebook button opens at Quests with an unread entry');
  await page.evaluate(() => T.frame(10));
  await page.locator('#notebook [data-sec="todo"]').click();
  await settle(page);
  assert.equal((await state(page)).page, found.key, 'its tab goes straight to the unread entry');
  assert.deepEqual(await fresh(), { unread: [], cue: false, dots: [] }, 'seeing it marks it read');
  await closeAll(page);
  await page.evaluate(() => { const p = T.nb.pages.filter((x) => x.key.startsWith('a:'))[1]; T.nb.find(p.ids[0]); T.held.open('inventory'); T.held.swap('notebook'); });
  assert.match((await state(page)).page, /^a:/, 'the Tools tile still opens at a new entry');
  assert.deepEqual((await fresh()).unread, []);
  await closeAll(page);

  await page.evaluate(async () => {
    const { FindCard } = await import('/src/ui/kit/findcard.js');
    window.card = new FindCard(document.getElementById('hud'), 'catch-card');
    card.show({ name: 'Coho', tier: 'var(--ui-tier-1)', ms: 60000 });
    await new Promise((r) => setTimeout(r));
  });
  assert.equal(await page.evaluate(() => T.E.ownsEsc(T.E.WORLD_ESC)), false, 'the real find card holds Esc');
  assert.equal((await state(page)).chip, 'J');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, 'notebook', 'J opens over a real find card');
  await closeAll(page);
  await page.evaluate(async () => { card.el.hidden = true; await new Promise((r) => setTimeout(r)); });
  await page.evaluate(() => { window.rod = () => true; T.E.pushEsc(rod); });
  assert.equal((await state(page)).chip, 'J', 'simulated rod Esc registration (fishing.js equip) keeps the chip');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, 'notebook', 'J opens with a simulated rod Esc registration');
  await closeAll(page);
  await page.evaluate(() => T.E.popEsc(rod));

  await page.locator('#inv-btn').click();
  assert.equal((await state(page)).active, 'inventory', 'the Inventory button opens the Inventory I opens');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'inv-btn');
  assert.equal((await state(page)).chip, '', 'no J chip while the Inventory owns the keys');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, 'inventory', 'J does nothing while the Inventory is open');
  await page.keyboard.press('i');
  assert.equal((await state(page)).active, null, 'I puts the Inventory away');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'inv-btn', 'native focus stays on the button');
  assert.equal((await state(page)).chip, 'J', 'a focused HUD button keeps the J chip');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, 'notebook', 'J opens with a HUD button focused');
  await closeAll(page);
  await page.locator('#inv-btn').click();
  await page.locator('#inv-btn').click();
  assert.equal((await state(page)).active, null, 'a second click puts the Inventory away');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('i');
  assert.equal((await state(page)).active, 'inventory');
  await page.keyboard.press('i');
  assert.equal((await state(page)).active, null);

  await page.evaluate(async () => {
    const { dialog } = await import('/src/ui/kit/overlay.js');
    const scrim = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'ui-scrim', hidden: true, innerHTML: '<div class="ui-dialog"><button data-close="ok">OK</button></div>' }));
    window.modal = dialog(scrim, { locked: true });
    await new Promise((r) => setTimeout(r, 400));
  });
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null, 'a modal dialog stops J');
  const inv = await page.locator('#inv-btn').boundingBox();
  await page.mouse.click(inv.x + inv.width / 2, inv.y + inv.height / 2);
  assert.equal((await state(page)).active, null, 'the scrim takes a click on the Inventory button');
  await page.locator('#inv-btn').focus();
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    assert.equal((await state(page)).active, null, key + ' on the Inventory button does nothing under a modal');
  }
  await page.locator('#nb-cue').focus();
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).active, null, 'Enter on the Notebook button does nothing under a modal');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null, 'J stays stopped');
  await page.locator('.ui-scrim [data-close]').click();
  await page.evaluate(() => modal);
  await page.locator('#inv-btn').focus();
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).active, 'inventory', 'Enter on the focused Inventory button opens it once the modal closes');
  await closeAll(page);
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => { T.base.mp.chat.isOpen = true; });
  assert.equal((await state(page)).chip, '');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null, 'open chat stops J');
  await page.evaluate(() => { T.base.mp.chat.isOpen = false; window.field = document.body.appendChild(document.createElement('input')); field.focus(); });
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null, 'typing stops J');
  await page.evaluate(() => field.remove());
  for (const props of [{ repeat: true }, { ctrlKey: true }, { shiftKey: true }, { isComposing: true }]) {
    await fire(page, 'KeyJ', props);
    assert.equal((await state(page)).active, null, 'J ignores ' + Object.keys(props)[0]);
  }
  await page.evaluate(() => T.K.context(() => ({ decor: true })));
  assert.equal((await state(page)).chip, '', 'decorating, J nudges the piece');
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null);
  await page.evaluate(() => T.K.context(() => ({})));
  assert.equal((await state(page)).chip, 'J');

  await page.keyboard.down('j');
  await page.evaluate(() => T.held.update(0.05));
  await page.keyboard.down('j');
  await page.keyboard.down('j');
  assert.equal((await state(page)).active, 'notebook', 'repeats keep the opening book');
  await page.keyboard.up('j');
  await page.keyboard.down('j');
  assert.equal(await page.evaluate(() => T.held.active), null, 'a fresh J puts it away during the entrance');
  await page.keyboard.down('j');
  await page.keyboard.down('j');
  assert.equal((await state(page)).active, null, 'a held close never reopens');
  await page.keyboard.up('j');

  await page.evaluate(() => { T.K.set('handbook', 0, 'Semicolon'); T.K.set('book', 0, 'Quote'); });
  assert.equal((await state(page)).chip, ';');
  assert.equal(await page.locator('#inv-btn kbd').textContent(), "'");
  await page.keyboard.press('j');
  assert.equal((await state(page)).active, null);
  await page.keyboard.press(';');
  assert.equal((await state(page)).page, 'quests');
  await closeAll(page);
  await page.keyboard.press("'");
  assert.equal((await state(page)).active, 'inventory', 'the remapped Inventory key and the button stay one action');
  await page.locator('#inv-btn').click();
  assert.equal((await state(page)).active, null);
  await page.close();
  page = await mount(context, '&keep=1');
  assert.equal((await state(page)).chip, ';', 'a saved remap survives a reload');
  assert.equal(await page.locator('#inv-btn kbd').textContent(), "'");
  await page.evaluate(() => { T.K.set('handbook', 0, null); T.K.set('book', 0, null); T.K.set('book', 1, null); });
  assert.equal((await state(page)).chip, '', 'no chip when unbound');
  assert.ok(await page.locator('#inv-btn kbd').isHidden(), 'no Inventory key chip when unbound');
  await page.locator('#inv-btn').click();
  assert.equal((await state(page)).active, 'inventory', 'the button still opens an unbound Inventory');
  await closeAll(page);
  await page.evaluate(() => T.K.reset());
  assert.equal((await state(page)).chip, 'J');
  await page.close();
  page = await mount(context, '&keep=1');
  assert.equal((await state(page)).chip, 'J', 'reset to defaults then reload keeps J');
  assert.equal(await page.locator('#inv-btn kbd').textContent(), 'I');
  await page.evaluate(() => localStorage.setItem('ubcsim.keys', JSON.stringify({ keys: { book: ['KeyI', 'KeyK'], handbook: ['KeyJ'] } })));
  await page.close();
  page = await mount(context, '&keep=1');
  assert.equal((await state(page)).chip, 'J', 'a legacy v1 save keeps J');
  await page.keyboard.press('j');
  assert.equal((await state(page)).page, 'quests');
  await page.close();
  await context.close();
}

const STATES = {
  none: [], quest: ['quest'], way: ['way'], courier: ['courier'], race: ['race'], track: ['way', 'quest'], mixed: ['way', 'courier', 'quest'], raceOver: ['way', 'quest', 'race'],
};
const EXPECT = { none: 'row', quest: 'tracker', way: 'row', courier: 'row', race: 'row', track: 'quest-row', mixed: 'quest-row', raceOver: 'row' };

// Each state on one page, in both directions: the button docks beside the quest group the tracker draws, else right after
// Inventory, with no overlap, no indent, a live J chip and a working click and J.
async function docking(width, height, party) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await mount(context, '', party ? 'party' : '');
  const order = ['none', 'quest', 'track', 'mixed', 'raceOver', 'mixed', 'courier', 'way', 'race', 'quest', 'none', 'way', 'track', 'quest', 'none'];
  for (const name of order) {
    const at = width + 'x' + height + (party ? ' party' : '') + ' ' + name;
    const m = await page.evaluate((views) => {
      const { tracker, views: show, measure } = journalhud;
      for (const by of ['race', 'track', 'courier', 'quest']) tracker.clear(by);
      for (const v of views) (v === 'way' ? show.way : show[v])();
      T.frame();
      const m = measure(), cue = T.nb.cue, r = cue.getBoundingClientRect();
      const quest = tracker.quest, group = quest && (quest === tracker.el ? tracker.el : quest).getBoundingClientRect();
      return { ...m, next: cue.nextElementSibling?.id ?? null, hit: cue.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), group: group && [Math.round(group.left), Math.round(group.top), Math.round(group.right), Math.round(group.bottom)], left: Math.round(tracker.el.getBoundingClientRect().left), party: parseFloat(getComputedStyle(document.getElementById('hud')).getPropertyValue('--party-w')) || 0 };
    }, STATES[name]);
    const where = m.cue.startsWith('row:') ? 'row' : m.cue;
    assert.equal(where, EXPECT[name], at + ': the button docks ' + EXPECT[name]);
    if (where === 'row') {
      assert.equal(m.cue, 'row:inv-btn', at + ': right after Inventory');
      assert.equal(m.next, 'phone-btn', at + ': before Phone, no gap');
      const inv = m.boxes['inv-btn'], cue = m.boxes['nb-cue'], phone = m.boxes['phone-btn'];
      assert.equal(cue[0] - inv[2], phone[0] - cue[2], at + ': even spacing in the row');
      assert.equal(cue[1], inv[1], at + ': on the row');
    } else {
      const cue = m.boxes['nb-cue'];
      assert.ok(cue[0] >= m.group[2], at + ': right of the quest group');
      assert.ok(cue[1] < m.group[3] && cue[3] > m.group[1], at + ': level with the quest group');
      assert.ok(cue[2] <= width, at + ': on screen');
    }
    if (m.boxes.tracker) assert.equal(m.left, 16 + (height <= 500 ? m.party : 0), at + ': no indent for the button');
    assert.deepEqual(m.overlaps, [], at + ': nothing overlaps');
    assert.ok(m.hit, at + ': the button takes its own click');
    assert.equal(m.keys['nb-cue'], 'J', at + ': the J chip shows');
  }
  for (const name of ['none', 'track', 'quest']) {
    await page.evaluate((views) => { const { tracker, views: show } = journalhud; for (const by of ['race', 'track', 'courier', 'quest']) tracker.clear(by); for (const v of views) show[v](); T.frame(); }, STATES[name]);
    await page.locator('#nb-cue').click();
    assert.deepEqual(await state(page), { active: 'notebook', page: 'quests', chip: '' }, name + ': a click opens Quests');
    await page.keyboard.press('j');
    assert.equal((await state(page)).active, null, name + ': J puts it away');
    await page.keyboard.press('j');
    assert.equal((await state(page)).page, 'quests', name + ': J opens Quests');
    await closeAll(page);
  }
  await page.close();
  await context.close();
}

async function layout() {
  for (const [width, height] of [[1280, 800], [820, 480], [1024, 500]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    for (const arg of ['', 'track,party', 'track,long,party', 'long,home', 'way,courier,quest,party']) {
      const page = await mount(context, '', arg);
      const stats = await page.evaluate(async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return journalhud.measure(); });
      assert.deepEqual(stats.overlaps, [], width + 'x' + height + ' ' + arg + ': nothing overlaps, the location line included');
      for (const id of ['nb-cue', 'location', ...(arg.includes('track') ? ['tracker'] : [])]) assert.ok(stats.boxes[id], width + 'x' + height + ' ' + arg + ': ' + id + ' shows');
      const r = stats.boxes.tracker;
      if (r) assert.ok(r[2] <= width && r[3] <= stats.boxes.location[1], width + 'x' + height + ' ' + arg + ': the tracker ends above the location line');
      await page.close();
    }
    await context.close();
  }
}

async function touch(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2.625 });
  const page = await mount(context);
  for (const views of [['way', 'quest'], [], ['quest'], ['race']]) {
    const parent = await page.evaluate((views) => { const { tracker, views: show } = journalhud; for (const by of ['race', 'track', 'courier', 'quest']) tracker.clear(by); for (const v of views) show[v](); return T.nb.cue.parentElement.id; }, views);
    assert.equal(parent, 'hud-btns', 'touch keeps the Notebook in its top row with ' + (views.join('+') || 'no view'));
  }
  assert.ok(await page.locator('#inv-btn').isHidden(), 'no second Inventory button on touch');
  assert.ok(await page.locator('#t-bag').isVisible());
  assert.equal(await page.locator('.hud-btn kbd:visible').count(), 0, 'no keycaps on touch');
  await fire(page, 'KeyJ');
  assert.equal((await state(page)).page, 'quests', 'hardware J on touch opens at Quests');
  await fire(page, 'KeyJ');
  assert.equal((await state(page)).active, null, 'hardware J on touch puts it away');
  await page.tap('#nb-cue');
  assert.equal((await state(page)).page, 'quests');
  await closeAll(page);
  await page.close();
  await context.close();
}

try {
  await desktop();
  await layout();
  for (const [w, h, party] of [[1280, 800, false], [1280, 800, true], [820, 480, true], [820, 480, false]]) await docking(w, h, party);
  await touch(412, 915);
  await touch(360, 740);
  assert.deepEqual(errors, []);
  console.log('journal-keys-test: J and the Notebook button through main.js wiring, Quests first, Inventory button, owners, repeats, remaps, reloads and touch passed');
} finally {
  await browser.close();
}
