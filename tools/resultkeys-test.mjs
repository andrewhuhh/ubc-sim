// The result cards' close chip and the dismiss key (ui/ui.js dismissable, closeChip; main.js's dismiss handler, run from its
// own source as tools/capture-talk.js runs its key block): the chip follows live remaps and unbinding, the find card shows
// it on desktop only, it shows the key only while main.js's guards (dismissFree) and the bindings layers let it through,
// the race lobby keeps H for Ready, and a held key's repeats close nothing that appears later.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const MAIN = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const from = MAIN.indexOf("addEventListener('keydown', (e) => {\n  if (!K.is(e, 'dismiss')"), to = MAIN.indexOf('}, true);', from);
if (from < 0 || to < 0) throw new Error('main.js no longer has the dismiss handler');
const free = MAIN.match(/^const dismissFree = .*;$/m)?.[0], frame = MAIN.match(/^  syncClose\(dismissFree\(\)\);$/m)?.[0];
if (!free || !frame) throw new Error('main.js no longer has dismissFree or its syncClose frame call');
const HANDLER = free + '\nwindow.frame = () => {' + frame + '};\n' + MAIN.slice(from, to + '}, true);'.length);

const browser = await chromium.launch();
const errors = [];
async function mount(arg, { touch = false, width = 1280, height = 800, extra = '' } = {}) {
  const page = await browser.newPage({ hasTouch: touch, isMobile: touch, viewport: { width, height } });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (/^\/(api\/|src\/(main\.js|world\/(world|tileload|chunks)\.js)|data\/(campus|lots|world\/|terrain))/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL('..' + pathname, import.meta.url)) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=results&arg=' + arg + extra);
  await page.waitForFunction(() => window.capture);
  assert.equal(await page.evaluate(() => capture.ok || capture.error), true);
  return page;
}

const chipOf = (page) => page.evaluate(() => {
  const x = results.el.querySelector(':scope > .ui-x'), kbd = x?.querySelector('kbd');
  return { hot: !!x?.classList.contains('ui-hot'), key: kbd && kbd.checkVisibility() ? kbd.textContent : '', shown: !!x?.checkVisibility(), title: x?.title };
});

try {
  const find = await mount('catch');
  assert.deepEqual(await chipOf(find), { hot: true, key: 'H', shown: true, title: 'Close (H)' });
  await find.evaluate(() => results.K.set('dismiss', 0, 'KeyX'));
  assert.deepEqual(await chipOf(find), { hot: true, key: 'X', shown: true, title: 'Close (X)' });
  await find.evaluate(() => results.K.set('dismiss', 0, null));
  assert.deepEqual(await chipOf(find), { hot: false, key: '', shown: false, title: 'Close' }, 'unbound: no fake key on the find card');
  await find.evaluate(() => results.K.set('dismiss', 0, 'KeyH'));
  assert.equal((await chipOf(find)).key, 'H');

  const club = await mount('club', { extra: '&key=none&when=before' });
  assert.deepEqual(await chipOf(club), { hot: false, key: '', shown: true, title: 'Close' }, 'unbound: the plain X stays');
  await club.evaluate(() => results.K.set('dismiss', 0, 'KeyJ'));
  assert.equal((await chipOf(club)).key, 'J');

  for (const ctx of ['study', 'poster']) {
    const solo = await mount('toast', { extra: '&ctx=' + ctx });
    assert.deepEqual(await chipOf(solo), { hot: false, key: '', shown: true, title: 'Close' }, ctx + ': no key, dismiss is suspended');
  }
  const refused = await mount('catch', { extra: '&free=0' });
  assert.deepEqual(await chipOf(refused), { hot: false, key: '', shown: false, title: 'Close' }, 'refused: the find card stays bare');

  const lobby = await mount('lobby');
  assert.equal((await chipOf(lobby)).shown, false, 'the lobby card has no close chip');

  const page = await mount('catch');
  await page.evaluate(async (src) => {
    const [{ bindings: K }, ui, { FindCard }] = await Promise.all([import('/src/core/bindings.js'), import('/src/ui/ui.js'), import('/src/ui/kit/findcard.js')]);
    const log = (window.log = []), flags = (window.flags = {});
    K.context(() => flags);
    const fx = (window.fx = { K, syncClose: ui.syncClose, isTyping: (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName), state: 'play', held: { active: null }, busStops: { open: false },
      knockcam: { active: false }, dismiss: () => { const n = ui.dismiss(); if (n) log.push('dismiss'); return n; }, dismissedAt: ui.dismissedAt,
      tips: { dismiss: () => { log.push('tip'); return false; } } });
    new Function('fx', 'with (fx) { ' + src + ' }')(fx);
    frame();
    addEventListener('keydown', (e) => { if (!e.repeat && !fx.isTyping(e) && K.is(e, 'ready')) log.push('ready'); });
    const second = (window.second = new FindCard(document.getElementById('hud'), 'fungi-card'));
    window.showSecond = () => second.show({ name: 'Oyster mushroom', price: '$3.72', tier: '#aaa' });
    const input = Object.assign(document.createElement('input'), { id: 'typing' });
    document.body.append(input);
  }, HANDLER);
  const H = (repeat = false, target = 'window') => page.evaluate(([repeat, target]) => (target === 'window' ? window : document.getElementById(target))
    .dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', key: 'h', repeat, bubbles: true, cancelable: true })), [repeat, target]);
  const open = () => page.evaluate(() => [results.el.hidden, second.el.hidden]);
  const take = () => page.evaluate(() => log.splice(0));

  const owner = async (set, label) => {
    await page.evaluate(set);
    await page.evaluate(() => frame());
    assert.deepEqual(await chipOf(page), { hot: false, key: '', shown: false, title: 'Close' }, label + ': no key on the card');
    await H();
    assert.deepEqual(await open(), [false, true], label + ': H leaves the card');
    await page.evaluate(() => { fx.held.active = null; fx.state = 'play'; fx.busStops.open = fx.knockcam.active = false; for (const k in flags) delete flags[k]; frame(); });
    assert.deepEqual(await chipOf(page), { hot: true, key: 'H', shown: true, title: 'Close (H)' }, label + ' released: the key is back');
  };
  await owner(() => { fx.held.active = 'phone'; }, 'phone held');
  await owner(() => { fx.state = 'pause'; }, 'paused');
  await owner(() => { fx.busStops.open = true; }, 'bus board');
  await owner(() => { flags.poster = true; }, 'placing a poster');
  await owner(() => { flags.study = true; }, 'studying');
  await page.evaluate(() => results.el.click());
  assert.deepEqual(await open(), [true, true], 'a click still closes');
  await page.evaluate(() => { results.el.hidden = false; });
  await H(false, 'typing');
  assert.deepEqual(await open(), [false, true], 'typing never closes');
  await H();
  assert.deepEqual(await open(), [true, true]);
  assert.deepEqual(await take(), ['dismiss']);
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(100);
    await H(true);
  }
  await page.evaluate(() => showSecond());
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(100);
    await H(true);
  }
  assert.deepEqual(await open(), [true, false], 'a held key leaves the second card open');
  assert.deepEqual(await take(), [], 'repeats close nothing and dismiss no tip');
  await page.waitForTimeout(450);
  await H();
  assert.deepEqual(await open(), [true, true], 'a fresh press closes it');
  assert.deepEqual(await take(), ['dismiss']);
  await page.evaluate(() => showSecond());
  await H();
  assert.deepEqual(await open(), [true, false], 'a fresh press within 400 ms of a close is still swallowed');
  assert.deepEqual(await take(), []);
  await page.waitForTimeout(450);
  await H();
  assert.deepEqual(await take(), ['dismiss']);
  await page.waitForTimeout(450);
  await page.evaluate(() => { flags.lobby = true; frame(); });
  await H();
  await H(true);
  assert.deepEqual(await take(), ['tip', 'ready'], 'with nothing to close, the press goes on to a shared H (lobby Ready) once');

  for (const [w, h] of [[360, 740], [412, 915]]) {
    const touch = await mount('catch', { touch: true, width: w, height: h, extra: '&safe=1' });
    assert.deepEqual(await chipOf(touch), { hot: false, key: '', shown: false, title: 'Close' }, 'touch: no keycap');
    assert.equal(await touch.locator('#hud kbd[data-act="dismiss"]').count(), 0);
    await touch.locator('#fish-card').tap();
    assert.equal(await touch.evaluate(() => results.el.hidden), true, 'touch: a tap still closes');
    const race = await mount('race', { touch: true, width: w, height: h, extra: '&safe=1' });
    assert.deepEqual(await chipOf(race), { hot: false, key: '', shown: true, title: 'Close' });
  }
  assert.deepEqual(errors, []);
  console.log('Result close chips, live remaps, unbinding, held phone, pause, bus board, solo modes, click, lobby, held repeats, typing and touch: OK');
} finally {
  await browser.close();
}
