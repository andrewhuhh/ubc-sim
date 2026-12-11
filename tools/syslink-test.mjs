// Links in server lines (net/chat.js notice, net/protocol.js safeLink, the Discord invite) in real browsers: a { link } part
// is an anchor with target _blank and rel noopener noreferrer only for an https URL on LINK_HOSTS, else plain text; a
// player's line with a URL stays plain text; clicking the anchor records the click, releases the pointer lock and
// never reaches the page below it; on touch a tap does the same. Exits non-zero on a failure.
// node tools/syslink-test.mjs [--browser chromium|webkit]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : null;
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };



const PAGE = `<!doctype html><html><head><link rel="stylesheet" href="/src/ui/kit/tokens.css"><link rel="stylesheet" href="/ui.css"><link rel="stylesheet" href="/src/ui/kit/kit.css"><link rel="stylesheet" href="/style.css"></head>
<body><div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off"></div></div>
<script type="module">
import { Chat } from '/src/net/chat.js';
const on = {};
const net = { kind: 'relay', status: 'online', on: (k, fn) => (on[k] = fn), send() {}, peers: new Map() };
const safety = { onMute() {}, isMuted: () => false, hear() {}, show: (t) => t };
const chat = new Chat({ net, players: { say() {}, clearBubbles() {} }, safety, enabled: true, name: () => 'Me', onClose: () => {}, tips: null });
window.clicks = [];
window.below = 0;
document.addEventListener('click', () => window.below++);
chat.onLink = (u) => window.clicks.push(u);
window.chat = chat;
window.on = on;
window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE);
  const file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

async function run(type, launcher, touch) {
  const browser = await launcher.launch();
  const ctx = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: touch, isMobile: touch && type === 'chromium' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, type + ': page error ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.ready);
  const tag = type + (touch ? ' touch' : '');
  const notice = (parts) => page.evaluate((p) => { window.chat.notice(p, 'system'); }, parts);
  const anchors = () => page.evaluate(() => [...document.querySelectorAll('#chat-log a')].map((a) => [a.href, a.target, a.rel, a.textContent]));

  await notice(['Join · ', { link: 'https://discord.gg/pTsPVRr7gB', text: 'discord.gg/pTsPVRr7gB' }]);
  let a = await anchors();
  check(a.length === 1 && a[0][0] === 'https://discord.gg/pTsPVRr7gB' && a[0][1] === '_blank' && a[0][2] === 'noopener noreferrer', tag + ': an allowed https host renders an anchor with target and rel');
  for (const bad of ['http://discord.gg/x', 'https://evil.example/x', 'https://discord.gg.evil.example/x', 'javascript:alert(1)', 'https://u:p@discord.gg/x']) {
    await page.evaluate(() => (document.querySelector('#chat-log').innerHTML = ''));
    await notice([{ link: bad, text: 'bad ' + bad }]);
    check(!(await anchors()).length && /bad/.test(await page.evaluate(() => document.querySelector('#chat-log').textContent)), tag + ': ' + bad + ' stays plain text');
  }
  await page.evaluate(() => (document.querySelector('#chat-log').innerHTML = ''));
  await page.evaluate(() => window.on.chat('see https://discord.gg/pTsPVRr7gB <a href="https://discord.gg/x">x</a>', 7, { code: 'PEER001', name: 'Pat' }));
  check(!(await anchors()).length && /discord\.gg/.test(await page.evaluate(() => document.querySelector('#chat-log').textContent)), tag + ': a player line with a URL stays plain text');

  await page.evaluate(() => { document.querySelector('#chat-log').innerHTML = ''; window.chat.open(); });
  await notice([{ link: 'https://discord.gg/pTsPVRr7gB', text: 'discord.gg/pTsPVRr7gB' }]);
  await page.evaluate(() => document.querySelector('#chat-log a').addEventListener('click', (e) => e.preventDefault()));
  if (touch) await page.locator('#chat-log a').tap(); else await page.locator('#chat-log a').click();
  check((await page.evaluate(() => window.clicks)).length === 1, tag + ': a ' + (touch ? 'tap' : 'click') + ' records the click');
  check((await page.evaluate(() => window.below)) === 0, tag + ': the click never reaches the page below');
  await browser.close();
}

const browsers = [['chromium', chromium], ['webkit', webkit]].filter(([n]) => !only || n === only);
for (const [name, launcher] of browsers) {
  await run(name, launcher, false);
  await run(name, launcher, true);
}
server.close();
console.log(failed ? 'syslink-test: ' + failed + ' failed' : 'syslink-test: ok');
process.exit(failed ? 1 : 0);
