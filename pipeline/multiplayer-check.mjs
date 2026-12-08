// Two isolated tabs use the actual ?net=local transport and collision heights.
// Playwright serves every allowed request from disk. No server, login or relay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { attachSurvey } from '../tools/campus-survey.mjs';

const file = (name) => new URL('..' + name, import.meta.url);
const campus = JSON.parse(readFileSync(file('/data/campus.json')));
attachSurvey(campus);
const buildings = ['SHRM', 'FRWO'].map((code) => campus.buildings.find((b) => b.survey?.code === code));
assert.ok(buildings[0] && buildings[1]?.survey.tiers?.length, 'Missing surveyed roof fixtures');
const origin = 'http://127.0.0.1:8765';
const errors = [];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.routeWebSocket('**/*', (ws) => { errors.push('Unexpected socket'); return ws.close(); });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url()), p = url.pathname;
    if (url.origin === origin) {
      if (p === '/') return route.fulfill({ contentType: 'text/html', body:
        '<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>' });
      if (/^\/(src|vendor)\/[\w/.-]+\.js$/.test(p)) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(file(p)) });
      if (p === '/data/terrain.bin') return route.fulfill({ contentType: 'application/octet-stream', body: readFileSync(file(p)) });
      if (p.startsWith('/data/world/split/')) return route.fulfill({ status: 404 });
    }
    errors.push('Unexpected request: ' + url.href);
    return route.abort();
  });
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  const clients = await Promise.all(tabs.map(async (page, i) => {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin + '/?net=local&survey=1');
    return page.evaluate(async ({ buildings, i }) => {
      const { createNet } = await import('/src/net/net.js');
      const { prepareSurvey } = await import('/src/buildings/survey.js');
      const { Physics } = await import('/src/world/physics.js');
      const { loadTerrain, baseOf } = await import('/src/world/terrain.js');
      await loadTerrain();
      prepareSurvey({ buildings });
      const physics = new Physics({ buildings });
      const spots = [[-212, -575], [-910, -833]].map(([x, z], j) => {
        const b = buildings[j];
        const y = physics.groundAt(x, z, 150, -Infinity);
        if (!b.surveyed || Math.abs(y - baseOf(b) - b.survey.h) > 1e-5 || !Number.isFinite(y)) throw Error('Invalid collision elevation for ' + b.n);
        return { x, y, z, heading: j ? 0.25 : -1.25, mode: j ? 'idle' : 'walk', speed: j ? 0 : 2.5 };
      });
      window.net = createNet({ name: 'Test' + i, room: 'isolated-survey-check' });
      return { id: net.selfId, spots };
    }, { buildings, i });
  }));
  assert.deepEqual(clients[0].spots, clients[1].spots);
  const wait = (page, test, arg) => page.waitForFunction(test, arg, { polling: 40, timeout: 10000 });
  await Promise.all(tabs.map((page, i) => wait(page,
    (id) => net.kind === 'local' && net.peers.size === 1 && net.peers.has(id), clients[1 - i].id)));
  for (const phase of [0, 1]) {
    // Exchange rooftop positions, then swap roofs to exercise teleport snapshots.
    await Promise.all(tabs.map((page, i) => wait(page, ({ own, expected, id }) => {
      net.update(1 / 25, own);
      const s = net.peers.get(id)?.state;
      return s && ['x', 'y', 'z', 'speed', 'heading'].every((k) => Math.abs(s[k] - expected[k]) < 0.0051) && s.mode === expected.mode;
    }, { own: clients[i].spots[i ^ phase], expected: clients[i].spots[1 - (i ^ phase)], id: clients[1 - i].id })));
  }
  await tabs[1].evaluate(() => net.setEnabled(false));
  await wait(tabs[0], () => net.peers.size === 0);
  assert.deepEqual(errors, []);
  console.log('Local multiplayer OK. Join, bidirectional state, roof swap and leave passed in two tabs.');
  console.log(buildings.map((b, i) => ({ building: b.n, rise: b.survey.h, y: clients[0].spots[i].y })));
} finally {
  await browser.close();
}
