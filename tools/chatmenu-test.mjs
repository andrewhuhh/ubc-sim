// Clicks every button of the chat-name menu (ui/chatmenu.js) in real browsers, Chromium and WebKit: WebKit doesn't focus
// a button on click, the way Safari and iOS don't, so the chat input loses focus to nothing. The page runs the real
// Chat (net/chat.js) and chatMenu with stand-ins for the network, social and the phone, and checks that Profile and
// Message open the phone on that player, Add friend sends the request, Report asks for a reason (and a note for Other)
// before it sends, Mute and Block act, and staff's Mute and
// Timeout open their lengths, and a length or Ban asks to confirm (arm or the confirm sheet) without the menu closing. With chat open and closed, by mouse and by
// tap. Closing chat relocks the game's pointer unless the phone is up (lockIfFree in main.js), and a relock under the
// click shuts the phone or swallows the click, so the page counts every relock with the phone down and fails on any.
// Exits non-zero on a failure.
// node tools/chatmenu-test.mjs [--browser chromium|webkit]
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
<body><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off"></div>
<script type="module">
import '/src/ui/kit/press.js';
import { account } from '/src/net/account.js';
import { Chat } from '/src/net/chat.js';
import { chatMenu } from '/src/ui/chatmenu.js';
const log = (window.calls = []);
const on = {};
const net = { on: (k, fn) => (on[k] = fn) };
const safety = { muted: new Set(), reported: new Set(), onMute() {}, isMuted: (c) => safety.muted.has(c), hear() {}, show: (t) => t,
  mute: (c) => { log.push(['mute', c]); safety.muted.add(c); }, report: async (c, why) => { log.push(['report', c, why]); safety.reported.add(c); return null; } };
let phoneUp = false;
const chat = new Chat({ net, players: { say() {}, clearBubbles() {} }, safety, enabled: true, name: () => 'Me', onClose: () => { if (!phoneUp) log.push(['relock']); }, tips: null });
chat.setScope('local');
const social = { code: 'MEMEME1', ready: true, rel: '', relation: () => social.rel, act: async (a, c) => { log.push([a, c]); if (a === 'add') social.rel = 'outgoing'; return null; } };
window.fetch = async (url, init) => { log.push(['fetch', String(url), init?.body ? JSON.parse(init.body) : null]); return new Response('{"ban":{},"mute":{}}', { status: 201, headers: { 'Content-Type': 'application/json' } }); };
chatMenu({ chat, social, safety, toast: (t) => log.push(['toast', t]), profile: (c) => { phoneUp = true; log.push(['profile', c]); }, message: (c) => { phoneUp = true; log.push(['message', c]); } });
window.setup = (role) => {
  Object.assign(account, { online: true, role, roles: new Map() });
  social.rel = '';
  safety.muted.clear(); safety.reported.clear();
  phoneUp = false;
};
window.chat = chat;
window.say = (name, code) => on.chat('hello ' + Math.random(), Math.floor(Math.random() * 1e6), { name, code });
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, type + ': page error ' + e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.ready);
  const tag = type + (touch ? ' tap' : ' click');
  const press = (loc) => (touch ? loc.tap() : loc.click());
  const menuOpen = () => page.evaluate(() => !document.querySelector('.chat-menu').hidden);
  const calls = () => page.evaluate(() => window.calls);
  const open = async (role, chatOpen) => {
    await page.evaluate(([r, o]) => { window.setup(r); if (o) window.chat.open(); else window.chat.close(); window.calls.length = 0; window.say('Lucas Chan', 'LUCAS01'); }, [role, chatOpen]);
    if (!chatOpen) await page.evaluate(() => document.getElementById('chat').classList.add('open'));
    await press(page.locator('#chat-log b.who').last());
    if (!chatOpen) await page.evaluate(() => document.getElementById('chat').classList.remove('open'));
    return menuOpen();
  };
  const button = (act, text) => page.locator('.chat-menu button[data-act="' + act + '"]' + (text ? ':text-is("' + text + '")' : ''));

  for (const chatOpen of [true, false]) {
    const where = tag + (chatOpen ? ', chat open' : ', chat closed') + ': ';
    for (const act of ['profile', 'message']) {
      check(await open(null, chatOpen), where + 'name opens the menu');
      await press(button(act));
      check((await calls()).some((c) => c[0] === act && c[1] === 'LUCAS01'), where + act + ' opens the phone on that player');
      check(!(await calls()).some((c) => c[0] === 'relock'), where + act + ' closes chat without relocking the pointer');
    }
    await open(null, chatOpen);
    await press(button('add'));
    await page.waitForTimeout(50);
    check(!(await calls()).some((c) => c[0] === 'relock') && (!chatOpen || (await page.evaluate(() => window.chat.isOpen))), where + 'a press in the menu keeps chat open');
    check((await calls()).some((c) => c[0] === 'add' && c[1] === 'LUCAS01') && (await menuOpen()) && (await button('add', 'Requested').count()) === 1, where + 'Add friend sends the request and shows Requested');
    await press(button('report'));
    check((await menuOpen()) && (await page.locator('.chat-menu [data-reason]').count()) === 7, where + 'Report opens the reason picker and stays open');
    await press(button('rsend'));
    check(!(await calls()).some((c) => c[0] === 'report') && (await page.locator('.chat-menu .rp-hint').textContent()) === 'Pick a reason', where + 'Send without a reason asks for one');
    await press(page.locator('.chat-menu [data-reason="other"]'));
    await press(button('rsend'));
    check(!(await calls()).some((c) => c[0] === 'report') && (await page.locator('.chat-menu .rp-hint').textContent()) === 'Add a note', where + 'Other without a note asks for one');
    await press(button('rcancel'));
    check((await menuOpen()) && (await button('report', 'Report').count()) === 1, where + 'Cancel goes back to the buttons');
    await press(button('report'));
    await press(page.locator('.chat-menu [data-reason="spam"]'));
    await page.locator('.chat-menu .rp-note').fill('floods chat');
    await press(button('rsend'));
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'report' && c[2]?.reason === 'spam' && c[2].note === 'floods chat') && (await calls()).some((c) => c[0] === 'toast' && c[1] === 'Reported'), where + 'a picked reason and note send the report');
    check(!(await calls()).some((c) => c[0] === 'relock') && (!chatOpen || (await page.evaluate(() => window.chat.isOpen))) && (await button('report', 'Reported').count()) === 1, where + 'the picker keeps chat open and shows Reported');
    await press(button('mute'));
    check((await calls()).some((c) => c[0] === 'mute') && !(await menuOpen()), where + 'Mute mutes and closes');
    await open(null, chatOpen);
    await press(button('block'));
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'block'), where + 'Block blocks');

    await open('admin', chatOpen);
    await press(button('smute', 'Mute'));
    check((await menuOpen()) && (await button('smute', '1h').count()) === 1, where + 'staff Mute opens its lengths and stays open');
    await press(button('smute', '1h'));
    await page.waitForTimeout(await page.evaluate(async () => (await import('/src/ui/kit/arm.js')).ARM_GUARD));
    check(!(await calls()).some((c) => c[0] === 'fetch') && (await menuOpen()) && (await page.locator('.chat-menu button.armed').innerText()) === 'Click to confirm' && (await page.locator('.ui-arm-context').innerText()) === 'Mute Lucas Chan 1h?', where + 'staff Mute 1h asks to confirm');
    await press(page.locator('.chat-menu button[data-act="smute"][data-ms="3600000"]'));
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'fetch' && c[2]?.action === 'mute' && c[2].ms === 3600000), where + 'staff Mute 1h mutes');
    await open('admin', chatOpen);
    await press(button('timeout', 'Timeout'));
    check((await menuOpen()) && (await button('timeout', '24h').count()) === 1, where + 'staff Timeout opens its lengths and stays open');
    await press(button('modback'));
    check((await menuOpen()) && (await button('timeout', 'Timeout').count()) === 1, where + 'Cancel goes back');
    await press(button('timeout', 'Timeout'));
    await press(button('timeout', '24h'));
    check(!(await calls()).some((c) => c[0] === 'fetch') && (await menuOpen()) && (await page.locator('.chat-menu .ui-confirm').count()) === 1, where + 'staff Timeout 24h asks to confirm');
    await press(button('modgo'));
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'fetch' && c[2]?.action === 'timeout' && c[2].ms === 86400000), where + 'staff Timeout 24h times out');
    await open('admin', chatOpen);
    await press(button('ban', 'Ban'));
    check((await menuOpen()) && (await button('modgo', 'Ban').count()) === 1, where + 'staff Ban asks to confirm and stays open');
    await press(button('modgo', 'Ban'));
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'fetch' && c[2]?.action === 'ban'), where + 'staff Ban confirmed bans');
    check(!chatOpen || (await page.evaluate(() => window.chat.isOpen)), where + 'chat is still open after the staff buttons');
  }
  await browser.close();
}

for (const [type, launcher] of [['chromium', chromium], ['webkit', webkit]]) {
  if (only && only !== type) continue;
  for (const touch of [false, true]) await run(type, launcher, touch);
}
server.close();
console.log(failed ? failed + ' failed' : 'chat menu: every button works');
process.exit(failed ? 1 : 0);
