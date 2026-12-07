// Keys after the onboarding, in Chromium: the real Phone onboarding (ui/phone/phone.js), the real chat-key gate
// (core/chatkey.js) and bindings, with stand-ins for the Closet and for main.js start(). Plays through Quick start (ready,
// and pressed again while still loading) and through Customize with the Closet's Randomize clicked, then checks that
// T and Enter open chat in play, that Enter never re-runs Quick start or presses Randomize, and that nothing in the phone
// keeps focus. chat-check.mjs ties the stand-in start() to main.js. Exits non-zero on a failure.
// node tools/onboardkeys-test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' };

const PAGE = `<!doctype html><html><head><link rel="stylesheet" href="/src/ui/kit/tokens.css"><link rel="stylesheet" href="/ui.css"><link rel="stylesheet" href="/src/ui/kit/kit.css"><link rel="stylesheet" href="/style.css"><script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script></head>
<body><div id="phone" class="held-in"></div>
<script type="module">
import { Phone } from '/src/ui/phone/phone.js';
import { opensChat } from '/src/core/chatkey.js';
const log = (window.calls = []);
let state = 'intro';
const look = { id: 'look', name: 'Closet', icon: '', render(el) {
  el.innerHTML = '<button type="button" id="char-random">Randomize</button>';
  el.querySelector('#char-random').addEventListener('click', () => log.push('randomize'));
} };
const phone = new Phone({ root: document.getElementById('phone'), place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => ({ ok: true }),
  setFun() {}, pov: () => false, setPov() {}, spawn: () => 'Spawn', dressRandom: () => log.push('dressRandom'), play: () => start(true),
  openBag() {}, isOut: () => false, putAway() {}, buzz() {} });
phone.addApp(look);
function start(onboarded = false) {
  if (state !== 'intro' || (phone.screen === 'onboard' && !onboarded)) return;
  if (phone.screen === 'onboard') phone.lockscreen();
  state = 'play';
  log.push('play');
}
addEventListener('keydown', (e) => {
  if (!opensChat(e, state === 'play' && phone.screen !== 'onboard')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  log.push('chat');
}, true);
window.setup = (ready) => {
  state = 'intro';
  log.length = 0;
  phone.onboard(true);
  phone.rise();
  phone.setStatus(ready ? '' : 'Loading', ready);
};
window.ready = () => phone.setStatus('', true);
window.where = () => ({ state, screen: phone.screen, focus: document.activeElement === document.body || !document.activeElement, lent: !!document.querySelector('.ph-look-slot #char-random') });
window.loaded = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForFunction(() => window.loaded);
  const calls = () => page.evaluate(() => window.calls.slice());
  const count = async (what) => (await calls()).filter((c) => c === what).length;
  const where = () => page.evaluate(() => window.where());
  const tap = async (code) => { await page.keyboard.press(code); await page.waitForTimeout(30); };
  const inPlay = async (tag, randoms, pressed = 0) => {
    const w = await where();
    check(w.state === 'play' && w.screen !== 'onboard', tag + ': Play leaves the onboarding screen');
    check(w.focus, tag + ': nothing in the phone keeps focus');
    check(!w.lent, tag + ': the Closet goes back to its app');
    const before = await count('chat');
    await tap('KeyT');
    check((await count('chat')) === before + 1, tag + ': T opens chat');
    await tap('Enter');
    check((await count('chat')) === before + 2, tag + ': Enter opens chat');
    check((await count('dressRandom')) === randoms && (await count('randomize')) === pressed, tag + ': Enter re-dresses nothing');
  };

  await page.evaluate(() => window.setup(true));
  await tap('Enter');
  await page.waitForTimeout(50);
  check((await count('dressRandom')) === 1, 'quick start: Enter dresses a random starter look once');
  await inPlay('quick start', 1);

  await page.evaluate(() => window.setup(false));
  await tap('Enter');
  await page.waitForTimeout(50);
  await tap('Enter');
  await tap('KeyT');
  await page.waitForTimeout(50);
  check((await count('dressRandom')) === 1 && (await where()).screen === 'onboard', 'quick start while loading: Enter again keeps the first look');
  check((await count('chat')) === 0, 'quick start while loading: T does not open chat before play');
  await page.evaluate(() => window.ready());
  await page.waitForTimeout(50);
  await inPlay('quick start while loading', 1);

  await page.evaluate(() => window.setup(true));
  await page.click('.ph-onboard [data-go="next"]');
  await page.waitForTimeout(50);
  await page.click('.ph-look-slot #char-random');
  check((await count('randomize')) === 1, 'customize: the lent Closet takes clicks');
  for (let i = 0; i < 10 && (await where()).state !== 'play'; i++) {
    await page.click('.ph-onboard .ph-nav [data-go="next"]');
    await page.waitForTimeout(50);
  }
  await inPlay('customize', 0, 1);
} finally {
  await browser.close();
  server.close();
}
if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('onboardkeys-test: ok');
