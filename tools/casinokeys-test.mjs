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
    if (pathname === '/tools/capture.js') return route.fulfill({ contentType: 'text/javascript', body: '' });
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html');
  await page.evaluate(async () => {
    const { TableRail } = await import('/src/activities/casino/rail.js');
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { TOUCH } = await import('/src/core/quality.js');
    document.body.classList.toggle('touch', TOUCH);
    document.body.append(Object.assign(document.createElement('div'), { id: 'hud' }));
    const actions = [], ctx = { state: () => 'play', chat: {} };
    const leave = () => { popEsc(leave); rail.hide(); actions.push('exit'); };
    const rail = new TableRail((a, d) => {
      actions.push(a === 'bet' ? d.b : a);
      rail.render();
    }, leave);
    K.context(() => ({ table: !!rail.game }));
    pushEsc(leave);
    const table = (rows) => ({ fest: { ctx }, b: { id: 'test' }, view: () => ({ msg: '', rows }), spendable: 500 });
    const pad = {
      ...table([[{ kind: 'tray', a: 'chip', max: 500 }]]),
      round: { table: {}, online: true, r: 1, round: 1, phase: 'bet' }, chip: 100,
      spots: [['red', 'black'], ['n0']].map((row) => row.map((b) => ({ label: b, d: { b } }))),
    };
    const seat = table([[{ step: 'q', label: 'Count', show: '1', lo: false, hi: true }, { a: 'leave', label: 'Stand up' }, { a: 'bid', label: 'Bid' }]]);
    Object.assign(window, { rail, actions, pad, seat, K, ctx });
    rail.show(pad);
    await Promise.all(rail.el.getAnimations().map((a) => a.finished));
  });
  const actions = () => page.evaluate(() => actions.splice(0));
  const press = (key) => page.keyboard.press(key);
  const bet = page.locator('[data-a="bet"]');
  assert.equal(await page.locator('.tr button:disabled kbd').count(), 0);
  if (touch) {
    assert.equal(await page.locator('.tr kbd, .tr-picker').count(), 0);
    await press('1');
    await press('d');
    await press('Space');
    assert.deepEqual(await actions(), []);
    await page.locator('.tr-chip').first().tap();
    await press('Escape');
    assert.deepEqual(await actions(), ['chip', 'exit']);
    return;
  }
  assert.equal(await bet.isDisabled(), true);
  for (const key of ['Space', '1', 'd', 'd', 's']) await press(key);
  assert.deepEqual(await actions(), ['chip']);
  assert.equal(await page.locator('.tr-picker b').textContent(), 'n0');
  await page.keyboard.down('Space');
  await page.evaluate(() => { pad.round.r++; pad.round.round++; rail.render(); });
  assert.equal(await bet.isDisabled(), true);
  await press('a');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.deepEqual(await actions(), ['n0']);
  await page.evaluate(() => K.set('tableGo', 0, 'KeyD'));
  assert.equal(await page.locator('[data-a="next"] kbd').count(), 0);
  assert.equal(await bet.locator('kbd').textContent(), 'D');
  await press('Space');
  await press('d');
  assert.deepEqual(await actions(), ['black']);
  await page.evaluate(() => { pad.round.phase = 'shut'; });
  await press('d');
  await page.evaluate(() => { K.reset(); rail.show(seat); ctx.chat.isOpen = true; });
  await press('z');
  await page.evaluate(() => {
    ctx.chat.isOpen = false;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', isComposing: true, bubbles: true }));
  });
  await press('[');
  assert.deepEqual(await actions(), []);
  await press(']');
  await press('z');
  assert.deepEqual(await actions(), ['q+', 'leave']);
  for (const key of ['Enter', 'NumpadEnter']) {
    await page.keyboard.down(key);
    await page.locator('[data-a="bid"]').focus();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    assert.deepEqual(await actions(), []);
    await press(key);
    assert.deepEqual(await actions(), ['bid']);
  }
  await press('Escape');
  assert.deepEqual(await actions(), ['exit']);
}

try {
  await check(false);
  await check(true);
  assert.deepEqual(errors, []);
  console.log('Casino shortcuts: desktop and touch passed');
} finally {
  await browser.close();
}
