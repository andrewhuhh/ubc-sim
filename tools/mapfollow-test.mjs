// The phone's Map app follows the player (ui/map.js FullMap) through the isolated capture page
// (tools/capture.html?ui=mapfollow): it opens centred on the driving player and stays there; a mouse drag, a touch drag or a
// pinch stops it following and shows the re-centre button; the button brings it back to the player and hides; a tap and the
// zoom buttons keep it following; north stays up throughout, and the map's edge stays out of view at the hard wall. Desktop at 1440x900 and a touch phone at 390x844.
// node tools/mapfollow-test.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { HARD } from '../src/world/bounddata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=mapfollow&arg=centred';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const view = (page) => page.evaluate(() => {
  const s = window.mapfollow, v = s.view();
  return { ...v, off: Math.hypot(v.x - s.player.x, v.z - s.player.z) };
});
const northUp = (page) => page.evaluate(() => {
  const { map, player } = window.mapfollow, [px, py] = map.toScreen(player.x, player.z), [nx, ny] = map.toScreen(player.x, player.z - 100), [ex, ey] = map.toScreen(player.x + 100, player.z);
  return Math.abs(nx - px) < 1e-6 && ny < py && Math.abs(ey - py) < 1e-6 && ex > px;
});
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

try {
  const browser = await chromium.launch();
  for (const touch of [false, true]) {
    const tag = touch ? 'touch' : 'desktop';
    const ctx = await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => check(false, tag + ': page error ' + e.message));
    await page.goto(BASE);
    await page.waitForFunction(() => window.capture);
    check((await page.evaluate(() => window.capture.ok)), tag + ': the capture mounts');
    await page.evaluate(() => { window.mapfollow.drive = true; });
    for (let i = 0; i < 20; i++) await settle(page);
    let v = await view(page);
    check(v.follow && v.off < 0.01 && !v.button, tag + ': opens centred on the driving player, no re-centre button');
    check(await northUp(page), tag + ': following keeps north up while the player turns');
    const box = await page.locator('#map-canvas').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const cdp = touch ? await ctx.newCDPSession(page) : null;
    const touches = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    if (touch) await page.touchscreen.tap(cx + 40, cy + 40);
    else await page.mouse.click(cx + 40, cy + 40);
    await settle(page);
    v = await view(page);
    check(v.follow && !v.button && (await page.evaluate(() => window.mapfollow.picks.length)) === 1, tag + ': a tap picks a spot and keeps following');
    await page.click('.map-zoom [data-zoom="1.6"]');
    await settle(page);
    v = await view(page);
    check(v.follow && v.off < 0.01, tag + ': zoom in keeps following');
    if (touch) {
      await touches('touchStart', [[cx, cy]]);
      for (let i = 1; i <= 8; i++) await touches('touchMove', [[cx - i * 12, cy + i * 18]]);
      await touches('touchEnd', []);
    } else {
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(cx - i * 12, cy + i * 18);
      await page.mouse.up();
    }
    for (let i = 0; i < 10; i++) await settle(page);
    v = await view(page);
    check(!v.follow && v.off > 5 && v.button, tag + ': a drag stops following and shows the re-centre button (' + v.off.toFixed(0) + ' m off)');
    const before = v;
    for (let i = 0; i < 10; i++) await settle(page);
    const after = await view(page);
    check(after.x === before.x && after.z === before.z && after.off !== before.off, tag + ': the panned view stays put while the player drives on');
    if (touch) {
      const b = await page.locator('.map-recenter').boundingBox();
      check(b.width >= 44 && b.height >= 44, tag + ': the re-centre button is at least --ui-hit (' + b.width + 'x' + b.height + ')');
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    } else await page.click('.map-recenter');
    for (let i = 0; i < 4; i++) await settle(page);
    v = await view(page);
    check(v.follow && v.off < 0.01 && !v.button, tag + ': re-centre follows the player again and hides the button');
    check(await northUp(page), tag + ': re-centred, north is still up');
    if (touch) {
      await touches('touchStart', [[cx - 40, cy], [cx + 40, cy]]);
      for (let i = 1; i <= 6; i++) await touches('touchMove', [[cx - 40 - i * 10, cy - i * 6], [cx + 40 + i * 10, cy - i * 6]]);
      await touches('touchEnd', []);
      for (let i = 0; i < 4; i++) await settle(page);
      v = await view(page);
      check(!v.follow && v.button, tag + ': a pinch stops following and shows the re-centre button');
    } else {
      await page.mouse.move(cx + 100, cy + 100);
      await page.mouse.wheel(0, -300);
      for (let i = 0; i < 4; i++) await settle(page);
      v = await view(page);
      check(v.follow && v.off < 0.01, tag + ': the wheel zooms about the player while following');
    }
    const edge = await page.evaluate(([x0, z0]) => {
      const { map, player } = window.mapfollow;
      window.mapfollow.drive = false;
      Object.assign(player, { x: x0 + 5, z: z0 + 5 });
      map.recenter();
      const [wx, wz] = map.toWorld(0, 0);
      return { follow: map.follow, wx, wz };
    }, HARD);
    check(edge.follow && edge.wx >= HARD[0] - 1e-6 && edge.wz >= HARD[1] - 1e-6, tag + ': following into the hard wall\'s corner keeps the map\'s edge out of view');
    await ctx.close();
  }
  await browser.close();
} catch (e) {
  check(false, String(e.stack || e));
}
server.close();
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
