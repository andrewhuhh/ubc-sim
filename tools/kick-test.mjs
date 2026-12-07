// A staff kick holds the client disconnected: through the isolated capture page (tools/capture.html?ui=kick), a
// Presence socket closed with STAFF.kick.close shows "Disconnected by a moderator" and doesn't reopen on its own;
// Enter or Reconnect reopens it at once. A plain drop still reconnects by itself.
// node tools/kick-test.mjs [--shots dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { STAFF } from '../src/net/protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=kick';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.kickTest);
  const opened = () => page.evaluate(() => window.kickTest.opened.length);
  const screen = page.locator('.ui-dialog', { hasText: 'Disconnected by a moderator' });
  check((await opened()) === 1, 'the Presence socket opens');

  await page.evaluate((code) => window.kickTest.drop(code), STAFF.kick.close);
  await screen.waitFor({ state: 'visible', timeout: 2000 });
  check(true, 'a kick shows "Disconnected by a moderator"');
  if (shots) await page.waitForTimeout(600), await page.screenshot({ path: path.join(shots, 'kick.png') });
  await page.waitForTimeout(3000);
  check((await opened()) === 1, 'a kicked socket stays closed (no reconnect after 3 s)');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.kickTest.opened.length === 2, null, { timeout: 1000 });
  check(true, 'Enter reconnects at once');
  await screen.waitFor({ state: 'detached', timeout: 2000 });
  check(true, 'the screen goes away');

  await page.waitForTimeout(100);
  await page.evaluate((code) => window.kickTest.drop(code), STAFF.kick.close);
  await screen.waitFor({ state: 'visible', timeout: 2000 });
  await page.waitForTimeout(1500);
  check((await opened()) === 2, 'a second kick holds it closed again');
  await screen.getByRole('button', { name: 'Reconnect' }).click();
  await page.waitForFunction(() => window.kickTest.opened.length === 3, null, { timeout: 1000 });
  check(true, 'Reconnect reconnects at once');

  await page.waitForTimeout(100);
  await page.evaluate(() => window.kickTest.drop(1006));
  await page.waitForFunction(() => window.kickTest.opened.length === 4, null, { timeout: 4000 });
  check((await screen.count()) === 0, 'a plain drop reconnects by itself, with no screen');
  await browser.close();
} catch (e) {
  check(false, String(e?.message || e));
} finally {
  server.close();
}
if (failed) {
  console.log(failed + ' failed');
  process.exit(1);
}
