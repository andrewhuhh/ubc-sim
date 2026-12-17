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
  await page.goto('http://capture.test/tools/capture.html?ui=courier&arg=active');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async () => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { phone, courier, held } = window.__courier;
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { TrackOffer } = await import('/src/ui/marks/track.js');
    const { BusStops } = await import('/src/world/busstops.js');
    const { FullMap } = await import('/src/ui/map.js');
    const actions = [], noop = () => {};
    K.context(() => ({}));
    courier.track = () => actions.push('courier');
    addEventListener('keydown', (e) => {
      if (!held.active || !held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    const board = new BusStops({ player: { pos: { x: 0, y: 0, z: 0 } }, resume: () => actions.push('close') });
    board.go = (id) => actions.push('stop:' + id);
    board.list = Array.from({ length: 18 }, (_, i) => ({ name: 'Stop ' + i, x: i * 100, z: 0 }));
    board.found = new Set(board.list.map((s) => s.name));
    board.near = board.list[0];
    const marks = { tracked: true, track: (p) => actions.push(p.name), untrack: () => actions.push('untrack') };
    const offer = new TrackOffer({ marks, resolve: (t) => t, ready: () => !held.active && !board.open });
    for (const name of ['old', 'new']) {
      const host = document.createElement('div');
      document.body.append(host);
      offer.attach(host, { name });
    }
    const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
    const el = doc.querySelector('#map');
    phone.body.append(el);
    const player = { x: -603, z: -475, heading: 0 };
    const map = new FullMap(el, { paint: noop }, { places: [], markers: () => ({ player, players: [] }), locate: () => player });
    phone.addApp({ id: 'map', name: 'Map', icon: '', onOpen: () => map.center(-540, -400) });
    map.controls.addEventListener('click', (e) => actions.push(e.target.closest('button').getAttribute('aria-label')));
    Object.assign(window, { phone, held, board, offer, actions, K, modal: (on) => (on ? pushEsc : popEsc)(noop) });
  });
  const press = (key) => page.keyboard.press(key);
  const actions = () => page.evaluate(() => actions.splice(0));
  const repeat = async (key, focus) => {
    await page.keyboard.down(key);
    if (focus) await page.focus(focus);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  await press('g');
  assert.deepEqual(await actions(), []);
  assert.equal(await page.locator('#phone [data-keycap], #phone [data-shortcut]').count(), 0);
  await page.evaluate(() => phone.openApp('map'));
  await press('g');
  await repeat('1');
  await press('2');
  await press('3');
  await press('3');
  assert.deepEqual(await actions(), []);
  assert.equal(await page.locator('#map [data-keycap], #map [data-shortcut]').count(), 0);
  await page.click('.map-ctl [data-zoom]');
  assert.deepEqual(await actions(), ['Zoom in']);
  await page.evaluate(() => {
    held.close();
    offer.sync();
  });
  assert.equal(await page.locator('.track-chip[data-keycap]').count(), touch ? 0 : 1);
  await repeat('g');
  await press('g');
  assert.deepEqual(await actions(), ['new', 'untrack']);
  await page.evaluate(() => board.show());
  await page.locator('#stop-board').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  assert.equal(await page.locator('#stop-board [data-keycap]').count(), touch ? 0 : 9);
  await page.evaluate(() => modal(true));
  await press('1');
  await page.evaluate(() => modal(false));
  await repeat('1');
  await press('Numpad2');
  assert.deepEqual(await actions(), ['stop:1', 'stop:2']);
  if (!touch) {
    await press('ArrowUp');
    await repeat('Enter');
    assert.deepEqual(await actions(), ['stop:17']);
    await page.evaluate(() => {
      board.list[8].x = 30;
      board.render();
      board.panel.querySelector('.sb-list').scrollTop = 0;
      K.set('weapon1', 0, 'BracketRight');
    });
    await press('1');
    await press(']');
    assert.deepEqual(await actions(), ['stop:8']);
    await repeat('NumpadEnter', '[data-go="8"]');
    assert.deepEqual(await actions(), []);
    await press('NumpadEnter');
    assert.deepEqual(await actions(), ['stop:8']);
  }
  await press('e');
  assert.deepEqual(await actions(), ['close']);
  await page.close();
}

try {
  await check(false);
  await check(true);
  assert.deepEqual(errors, []);
  console.log('travelkeys: desktop and touch passed');
} finally {
  await browser.close();
}
