import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch(), errors = [];
const out = process.argv[2];
const spies = {
  '/src/economy/inventory.js': ['take', 'lock', 'sellPieces', 'setAutoRules'],
  '/src/economy/home.js': ['stow', 'unstow'],
};

async function mount(width, height, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2.625 : 1 });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { pathname, search, host } = new URL(route.request().url());
    if (host !== 'inventory.test' || /^\/(api\/|src\/(main\.js|world\/(world|tileload|chunks)\.js)|data\/(campus|lots|world\/|terrain))/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    if (spies[pathname] && !search) {
      const exports = spies[pathname].map((name) => `export const ${name} = (...args) => { calls.push(['${name}', ...args]); return {ok:true,c:100}; };`);
      if (pathname.endsWith('inventory.js')) exports.push('export const sellQuote = (id, us) => ({ok:true,c:us.length*unit});');
      return route.fulfill({ contentType: 'text/javascript', body: `export * from '${pathname}?real';\n` + exports.join('\n') });
    }
    return route.fulfill({ path: fileURLToPath(new URL('..' + pathname, import.meta.url)) });
  });
  await page.goto('http://inventory.test/tools/capture.html?ui=inventory&arg=parcelnudge&shortcuts&bag=coho,coho,coho,herring,rockfish,fungi:oyster,box:tidewater,compass&pieces=tidewater.hoodie.solid.kelp*14');
  await page.waitForFunction(() => window.capture);
  assert.equal(await page.evaluate(() => capture.ok), true);
  await page.evaluate(async () => {
    const { Held } = await import('/src/player/held.js');
    const { bindings: K } = await import('/src/core/bindings.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { ARM_MS, ARM_GUARD } = await import('/src/ui/kit/arm.js');
    const inv = window.inventory, held = new Held({ player: {}, blocked: () => false, release() {}, lock() {} });
    const shop = { id: 'stub', short: 'Market', buys: { fish: 1 } };
    const modal = () => popEsc(modal);
    Object.assign(window, { K, inv, held, shop, calls: [], unit: 100, ARM_MS, ARM_GUARD, modal: () => pushEsc(modal) });
    const tools = inv.ctx.tools();
    Object.assign(inv.ctx, {
      escOwner: held.esc, market: () => ({ shop: window.shop }),
      quote: (list) => ({ one: unit, all: list.length > 1 ? list.length * unit : 0 }),
      sell: (...args) => calls.push(['sell', ...args]),
      sellBatch: ({ us, ps, n, c }) => calls.push(['batch', us, ps, n, c]),
      wear: (fit) => calls.push(['wear', Object.values(fit).find(Array.isArray)?.[4]]),
      tools: () => tools.map((t) => ({ ...t, use: () => calls.push(['tool', t.id]) })),
      locker: () => ({ cap: 10, items: [90, 91].map((u) => ({ k: 'catch', id: 'coho', u })) }),
    });
    held.register({ id: 'inventory', key: 'book', root: inv.root, onKey: (e) => inv.onKey(e), onEsc: () => inv.onEsc(),
      onOpen: () => inv.show(true), onClose: () => inv.show(false) });
    held.open('inventory');
    inv.root.classList.add('held-in');
    inv.setTab('fish');
    window.pickFish = () => inv.pick(inv.shown.find((g) => g.key === 'catch:coho'));
    pickFish();
    addEventListener('keydown', (e) => {
      if (!held.active || opensChat(e, true) || e.target.matches?.('input, textarea, select')) return;
      if (held.keydown(e)) e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  });
  if (touch) await page.addStyleTag({ content: ':root { --ui-safe-t: 40px; --ui-safe-b: 24px; --ui-safe-l: 12px; --ui-safe-r: 12px; }' });
  await page.waitForLoadState('networkidle');
  return page;
}

async function shot(page, name) {
  if (out) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
}

async function preOpen(page) {
  const labels = await page.evaluate(async () => {
    const { Inventory } = await import('/src/ui/inventory/inventory.js');
    K.context(() => { throw new Error('Binding context not ready'); });
    const bag = new Inventory({ tools: () => [{ id: 'notebook', name: 'Notebook', verb: 'Open' }] });
    K.context(() => ({}));
    bag.setTab('tools');
    K.context(() => { throw new Error('Binding context not ready'); });
    bag.tabs.querySelector('[data-tab="tools"]').click();
    bag.keys.refresh();
    const result = [bag.pref.tab, bag.fb.dataset.keycap ?? null];
    K.context(() => ({}));
    bag.root.hidden = false;
    bag.show(true);
    result.push(bag.pref.tab, bag.fb.dataset.keycap, bag.detail.querySelector('[data-act="use"]').dataset.keycap);
    K.set('interact', 0, 'KeyG');
    result.push(bag.fb.dataset.keycap !== 'G', bag.detail.querySelector('[data-act="use"]').dataset.keycap);
    bag.show(false);
    bag.root.hidden = true;
    K.reset();
    bag.setTab('tools');
    bag.root.hidden = false;
    bag.show(true);
    result.push(bag.fb.dataset.keycap, bag.detail.querySelector('[data-act="use"]').dataset.keycap);
    bag.show(false);
    bag.root.remove();
    return result;
  });
  assert.deepEqual(labels, ['tools', null, 'tools', 'G', 'E', true, 'G', 'G', 'E']);
}

try {
  const page = await mount(1440, 900), run = (fn) => page.evaluate(fn);
  await preOpen(page);
  const key = (name) => page.keyboard.press(name);
  const check = async (...expected) => assert.deepEqual(await run(() => calls.splice(0)), expected);
  const armed = async () => page.locator('.inv-sale.armed').count();
  const wait = async () => page.waitForTimeout(await run(() => ARM_GUARD + 35));
  const sell = page.locator('.inv-acts [data-act="sell"]');
  await shot(page, 'actions');
  await page.keyboard.down('v');
  await wait();
  await page.keyboard.down('v');
  await page.keyboard.up('v');
  assert.equal(await armed(), 1);
  assert.equal(await sell.textContent(), 'Click to confirm');
  assert.equal(await sell.getAttribute('data-keycap'), 'V');
  await shot(page, 'armed');
  await check();
  await key('v');
  await check(['sell', 'catch:coho', false]);
  await key('y');
  await wait();
  await page.locator('[data-act="sellall"]').click();
  await check(['sell', 'catch:coho', true]);
  await sell.click();
  await check(['sell', 'catch:coho', false]);
  await run(() => document.activeElement.blur());
  await sell.focus();
  await page.keyboard.down('Enter');
  await wait();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await check();
  assert.equal(await armed(), 1);
  await key('Escape');
  await run(() => document.activeElement.blur());
  await key('v');
  await key('Escape');
  await check();
  assert.equal(await armed(), 0);
  await key('v');
  await wait();
  await run(() => unit++);
  await key('v');
  await check();
  await key('v');
  await run(() => inv.pick(inv.shown.find((g) => g.key === 'catch:herring')));
  await wait();
  await key('v');
  await check();
  assert.equal(await armed(), 1);
  await page.waitForTimeout(await run(() => ARM_MS + 50));
  assert.equal(await armed(), 0);
  await run(() => { unit = 100; pickFish(); });
  await key('v');
  await key('v');
  await check();
  await key('Escape');
  await page.keyboard.down('x');
  await page.keyboard.down('x');
  await page.keyboard.up('x');
  await check();
  assert.equal(await page.locator('[data-act="drop"]').textContent(), 'Click to confirm');
  await key('Escape');
  await key('x');
  await run(() => inv.fill());
  await key('x');
  await check();
  await key('Escape');
  await key('x');
  await key('x');
  await check(['take', [3]]);
  await key('r');
  await key('n');
  await check(['stow', [3]], ['stow', [1, 2, 3]]);
  await key('9');
  await key('e');
  await key('n');
  await check(['unstow', [91]], ['unstow', [90, 91]]);
  await key('2');
  await run(() => pickFish());
  await key('l');
  await check(['lock', [1, 2, 3], [], true]);
  await run(() => { inv.sel.list.forEach((x) => x.lk = 1); inv.fill(); });
  await key('l');
  await check(['lock', [1, 2, 3], [], false]);
  await key('x');
  assert.equal(await run(() => inv.armed), null);
  await run(() => { inv.sel.list.forEach((x) => delete x.lk); inv.fill(); });
  await key('p');
  const herring = page.locator('.inv-card[data-key="catch:herring"]:not([hidden])');
  await herring.click();
  assert.equal(await run(() => inv.sel.key === 'catch:herring' && inv.detail.querySelector('h2').textContent === inv.sel.name), true);
  await herring.click();
  await run(() => { document.activeElement.blur(); pickFish(); });
  await key('q');
  assert.equal(await run(() => inv.chosen.size), 3);
  await key('q');
  assert.equal(await run(() => inv.chosen.size), 0);
  await key('e');
  await shot(page, 'selection');
  await key('l');
  await check(['lock', [1, 2, 3], [], true]);
  await key('b');
  await shot(page, 'quote');
  await key('Escape');
  await key('b');
  await run(() => unit++);
  await key('y');
  await check();
  await run(() => unit = 100);
  await key('b');
  await key('y');
  await check(['batch', [1, 2, 3], [], 3, 300]);
  await key('b');
  await key('y');
  await check(['batch', [1, 2, 3, 5, 4], [], 5, 500]);
  await key('g');
  await key('ArrowRight');
  await key('Space');
  await key('Escape');
  await key('h');
  await shot(page, 'auto');
  await key('Space');
  await check(['setAutoRules', ['r:fabled', 'r:common']]);
  await key('Escape');
  await run(() => { inv.only.r.clear(); inv.filter(); });
  await key('7');
  await shot(page, 'copies');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(300);
  await shot(page, 'compact');
  assert.ok(await run(() => [...document.querySelectorAll('.inv-copy.cursor button')].every((b) => {
    const a = b.getBoundingClientRect(), p = b.closest('.inv-copy').getBoundingClientRect();
    return a.left >= p.left && a.right <= p.right;
  })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await key(']');
  await key('e');
  await check(['wear', 'cap00001']);
  await key('k');
  await check(['lock', [], ['cap00001'], true]);
  await key('v');
  await wait();
  await shot(page, 'copy-armed');
  await key('v');
  await check(['sellPieces', 'stub', ['cap00001'], false]);
  await key('y');
  await wait();
  await key('y');
  await check(['sellPieces', 'stub', Array.from({ length: 13 }, (_, i) => 'cap' + String(i + 1).padStart(5, '0')), false]);
  for (let n = 2; n < 14; n++) await key(']');
  assert.equal(await run(() => inv.copyId), 'cap00013');
  await key('e');
  await check(['wear', 'cap00013']);
  await key('[');
  await key('k');
  await check(['lock', [], ['cap00012'], true]);
  await key('o');
  assert.equal(await run(() => document.activeElement === inv.sortEl), true);
  await run(() => inv.sortEl.blur());
  await key('f');
  await page.keyboard.type('vxl');
  assert.equal(await run(() => inv.q.value), 'vxl');
  await key('Escape');
  await check();
  await run(() => { inv.q.value = inv.query = ''; inv.filter(); inv.setTab('fish'); pickFish(); K.set('interact', 0, 'KeyV'); });
  assert.notEqual(await sell.getAttribute('data-keycap'), 'V');
  await run(() => { K.reset(); modal(); });
  await key('v');
  await key('1');
  assert.equal(await armed(), 0);
  assert.equal(await run(() => inv.pref.tab), 'fish');
  await check();
  await key('Escape');
  await run(async () => {
    const { items } = await import('/src/economy/inventory.js');
    const { BY_ID } = await import('/src/activities/fishing/fishloot.js');
    items().push(...Object.keys(BY_ID).map((id, n) => ({ id, k: 'catch', u: n + 100, at: n })));
    inv.fill();
    inv.pick(inv.shown[0]);
  });
  await key('p');
  for (let n = 0; n < 10; n++) await key('ArrowDown');
  assert.ok(await run(() => inv.grid.scroller.scrollTop > 0 && inv.grid.pool.size < inv.shown.length));
  await key('e');
  const cursor = await run(() => {
    const b = inv.grid.pool.get(inv.shown.indexOf(inv.sel));
    return { current: inv.sel.key, rendered: b?.dataset.key, chosen: [...inv.chosen] };
  });
  await shot(page, 'virtual');
  assert.equal(cursor.rendered, cursor.current);
  assert.deepEqual(cursor.chosen, [cursor.current], JSON.stringify(cursor));
  await check();
  await key('Escape');
  await run(async () => {
    const { items } = await import('/src/economy/inventory.js');
    items().push({ k: 'key', id: 'brock', u: 500, own: true, since: Date.now() });
    inv.ctx.recall = () => ({ why: () => null, go: () => calls.push(['recall']) });
    inv.fill();
    inv.setTab('tools');
    inv.pick(inv.shown.find((g) => g.kind === 'key'));
  });
  assert.equal(await page.locator('[data-act="recall"]').getAttribute('data-keycap'), 'Home');
  await key('Home');
  await check(['recall']);
  await run(() => { inv.ctx.recall = () => ({ why: () => 'Not here' }); inv.render(); });
  await key('Home');
  await check();
  await page.close();
  const narrow = await mount(720, 780);
  await narrow.keyboard.press('Escape');
  await narrow.waitForTimeout(400);
  await narrow.keyboard.press('ArrowRight');
  assert.equal(await narrow.evaluate(() => inv.root.classList.contains('picked')), false);
  await narrow.keyboard.press('e');
  await narrow.waitForTimeout(400);
  assert.equal(await narrow.evaluate(() => inv.root.classList.contains('picked')), true);
  await shot(narrow, 'narrow');
  await narrow.keyboard.press('Escape');
  assert.deepEqual(await narrow.evaluate(() => calls), []);
  await narrow.close();
  for (const [width, height] of [[412, 915], [360, 740]]) {
    const touch = await mount(width, height, true);
    assert.equal(await touch.locator('#inventory [data-keycap], #inventory kbd').count(), 0);
    await shot(touch, `touch-${width}`);
    await touch.locator('[data-act="sell"]').tap();
    assert.deepEqual(await touch.evaluate(() => calls), [['sell', 'catch:coho', false]]);
    await touch.close();
  }
  assert.deepEqual(errors, []);
  console.log('Inventory keyboard, confirmation, quantities, copies, focus and touch checks passed');
} finally {
  await browser.close();
}
