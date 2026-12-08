// Keys after the onboarding, in Chromium: the real Phone onboarding (ui/phone/phone.js), the real chat-key gate
// (core/chatkey.js) and bindings, with stand-ins for the Closet and for main.js start(). Plays through Quick start (ready,
// and pressed again while still loading) and through Customize with the Closet's Randomize clicked, then checks that
// T and Enter open chat in play, that Enter never re-runs Quick start or presses Randomize, and that nothing in the phone
// keeps focus. Then mounts the real Chat and checks the channel keys: Tab steps the channel in the open input (Party
// skipped out of one) unless a slash command's suggestions are up, and with chat closed Tab is left to Nearby. Last, / opens
// chat with / typed and Esc closes it, and the Tips key (F2) opens the real guidebook.
// chat-check.mjs ties the stand-in start() to main.js. Exits non-zero on a failure.
// node tools/onboardkeys-test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' };

const PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/ui/kit/tokens.css"><link rel="stylesheet" href="/ui.css"><link rel="stylesheet" href="/src/ui/kit/kit.css"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/touch.css"><script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script></head>
<body><div id="phone" class="held-in"></div><div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input"></div></div>
<script type="module">
import { Phone } from '/src/ui/phone/phone.js';
import { opensChat, chatText } from '/src/core/chatkey.js';
import { bindings as K } from '/src/core/bindings.js';
import { mountGuide } from '/src/ui/phone/tipsguide.js';
import { Chat } from '/src/net/chat.js';
import { ChatSafety } from '/src/net/chatsafety.js';
import { account } from '/src/net/account.js';
import { TOUCH } from '/src/core/quality.js';
account.online = true;
if (TOUCH) { document.documentElement.classList.add('touch'); document.body.classList.add('touch'); }
const log = (window.calls = []);
let state = 'intro', destination;
const look = { id: 'look', name: 'Closet', icon: '', render(el) {
  el.innerHTML = '<button type="button" id="char-random">Randomize</button>';
  el.querySelector('#char-random').addEventListener('click', () => log.push('randomize'));
} };
const phone = new Phone({ root: document.getElementById('phone'), place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => ({ ok: true }),
  setFun() {}, pov: () => false, setPov() {}, dressRandom: () => log.push('dressRandom'), play: () => { log.push(destination); start(true); },
  openBag() {}, isOut: () => false, putAway() {}, buzz() {} });
phone.addApp(look);
phone.addApp({ id: 'tips', name: 'Tips', icon: '', onOpen: (topic) => mountGuide(phone.apps.get('tips').el, topic) });
function start(onboarded = false) {
  if (state !== 'intro' || (phone.screen === 'onboard' && !onboarded)) return;
  if (phone.screen === 'onboard') phone.saveStarterIdentity();
  if (phone.screen === 'onboard') phone.lockscreen();
  state = 'play';
  log.push('play');
}
addEventListener('keydown', (e) => {
  if (!opensChat(e, state === 'play' && phone.screen !== 'onboard')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  log.push('chat');
  chat?.open(chatText(e));
}, true);
addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName) || state !== 'play' || !K.is(e, 'tips')) return;
  e.preventDefault();
  if (!e.repeat && !chat?.isOpen) phone.openApp('tips');
});
const noop = () => {};
let chat = null, suggesting = false, inParty = false;
window.mountChat = () => {
  const input = document.getElementById('chat-input');
  input.addEventListener('keydown', (e) => { if (e.key === 'Tab' && suggesting && (input.value.startsWith('/') || suggesting === 'mention')) e.preventDefault(); });
  chat = new Chat({ net: { on: noop, send: noop, kind: 'relay' }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam' });
  chat.completing = () => suggesting;
  chat.keys = (e) => suggesting && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && (log.push('pick'), e.preventDefault(), true);
  window.chat = chat;
  chat.party = { has: () => inParty, open: noop };
};
addEventListener('keydown', (e) => { if (e.key === 'Tab' && state === 'play') log.push('nearby'); });
window.chatState = () => ({ open: chat.isOpen, scope: chat.scope, value: chat.input.value, focus: document.activeElement === chat.input, hint: !!document.querySelector('.chat-tabkey')?.offsetParent, placeholder: chat.input.placeholder });
window.tabRects = () => [...document.querySelectorAll('.chat-tab')].map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }).join(' ');
window.chatBlur = () => { chat.keepOpen = () => true; chat.input.blur(); };
window.chatFocus = () => { chat.input.focus(); chat.keepOpen = null; };
window.chatSet = (o) => { if ('suggesting' in o) suggesting = o.suggesting; if ('party' in o) inParty = o.party; if ('value' in o) chat.input.value = o.value; };
window.setup = (ready, place = 'Martha Piper Fountain') => {
  state = 'intro';
  destination = place;
  log.length = 0;
  phone.onboard(true);
  phone.rise();
  phone.setStatus(ready ? '' : 'Loading', ready);
};
window.ready = () => phone.setStatus('', true);
window.guide = () => ({ app: phone.app, guide: !!document.querySelector('#phone .tg') });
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
  for (const [label, acc, profile, local, first, restore] of [
    ['fresh guest', { name: null }, null, null, true, false],
    ['server draft', { name: 'Robin', draft: true, look: { top: 'hoodie' } }, null, null, true, false],
    ['confirmed name only', { name: 'Robin' }, null, null, true, false],
    ['returning marker', { name: 'Robin' }, { onboarded: 1 }, null, false, false],
    ['returning local look', { name: 'Robin' }, null, { name: 'Robin' }, false, false],
    ['cookie-only confirmed look', { name: 'Robin', look: { top: 'hoodie' } }, { dirty: true }, null, false, true],
  ]) {
    const tab = await browser.newPage();
    await tab.route('**/api/session', (r) => r.fulfill({ json: { account: { id: 'test', ...acc } } }));
    await tab.goto('http://127.0.0.1:' + server.address().port + '/');
    const got = await tab.evaluate(async ([profile, local]) => {
      const { store } = await import('/src/core/store.js');
      const { connect, needsOnboarding } = await import('/src/net/account.js');
      if (profile) store.set('profile', profile);
      if (local) store.set('look', local);
      const remote = await connect();
      return [needsOnboarding(store.get('look', null)), !!remote];
    }, [profile, local]);
    check(got[0] === first && got[1] === restore, label + ': onboarding ' + first + ', restores confirmed look ' + restore);
    await tab.close();
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForFunction(() => window.loaded);
  const identities = [];
  await page.route('**/api/identity', (route) => { identities.push(route.request().postDataJSON()); return route.fulfill({ json: {} }); });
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
  const join = page.locator('.ph-onboard .ph-nav [data-go="next"]');
  for (let i = 0; i < 10 && (await where()).state !== 'play'; i++) {
    if (await page.getByText('All set', { exact: true }).isVisible()) check(await join.textContent() === 'Join', 'fountain: ready label is exactly Join');
    await page.click('.ph-onboard .ph-nav [data-go="next"]');
    await page.waitForTimeout(50);
  }
  await inPlay('customize', 0, 1);
  check((await count('Martha Piper Fountain')) === 1, 'Join enters at the fountain once');
  check(identities.length === 0, 'Quick start and untouched Customize write no identity');
  await page.evaluate(() => window.setup(false, 'Brock Commons'));
  for (let i = 0; i < 8 && !(await page.getByText('All set', { exact: true }).isVisible()); i++) await join.click();
  check(await page.locator('.ph-dots i').count() === 4, 'Customize keeps the original four steps');
  check(await page.getByLabel('Program', { exact: true }).inputValue() === '', 'no implied program');
  const status = page.getByLabel('Year / status');
  check(await status.inputValue() === '', 'no implied year or visitor status');
  check(await status.locator('optgroup').evaluateAll((g) => g.map((e) => e.label).join()) === 'Undergraduates,Other campus connections', 'undergraduates separated from other campus connections');
  const program = page.getByRole('combobox', { name: 'Program', exact: true });
  await program.fill('Nothing like this program 999');
  check(await page.getByText('No matching programs').isVisible(), 'arbitrary text is not a program');
  await status.selectOption('visitor');
  check(await join.textContent() === 'Join', 'residence: label is exactly Join');
  await join.click();
  check(await join.textContent() === 'Starting…', 'residence: Join waits for readiness');
  await page.evaluate(() => window.ready());
  await page.waitForFunction(() => document.querySelector('.ph-device').dataset.screen === 'lock');
  check((await count('Brock Commons')) === 1 && (await where()).state === 'play', 'queued Join enters at the residence once');
  check(identities.length === 1 && identities[0].standing === 'visitor' && identities[0].program === null, 'Join saves just the chosen tag at entry');
  const touchCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const touch = await touchCtx.newPage();
  const chosen = touch.waitForRequest((r) => r.url().endsWith('/api/identity') && r.method() === 'PUT');
  await touch.route('**/api/identity', (r) => r.fulfill({ json: {} }));
  await touch.goto('http://127.0.0.1:' + server.address().port + '/?touch=1');
  await touch.evaluate(() => window.setup(true));
  const next = touch.locator('.ph-onboard .ph-nav [data-go="next"]');
  for (let i = 0; i < 8 && !(await touch.getByText('All set', { exact: true }).isVisible()); i++) await next.tap();
  const search = touch.getByRole('combobox', { name: 'Program', exact: true });
  await search.tap();
  await search.fill('Computer Science');
  const bs = touch.getByRole('option', { name: /^(Computer Science) · B\.?Sc\.?$/i });
  const ba = touch.getByRole('option', { name: /^(Computer Science) · B\.?A\.?$/i });
  check(await bs.isVisible() && await ba.isVisible(), 'Computer Science options distinguish degrees');
  await search.fill('CPSC');
  check(await bs.isVisible() && await ba.isVisible(), 'program aliases find the degree variants');
  await search.fill('Computer Science BSc');
  check(await bs.isVisible() && !await ba.count(), 'adding a degree filters its other variant');
  await search.fill('Computer Science');
  await search.press('ArrowDown');
  await search.press('Enter');
  check(await search.getAttribute('aria-expanded') === 'false' && /Computer Science/i.test(await search.inputValue()), 'keyboard selects a catalogue match');
  await search.tap();
  await search.fill('Computer Science');
  await bs.tap();
  check(await next.textContent() === 'Join', 'touch: ready label is exactly Join');
  await next.tap();
  const body = (await chosen).postDataJSON();
  check(body.program === 'computer-science-bsc' && body.standing === null, 'touch Join saves the program ID without assigning status: ' + JSON.stringify(body));
  await touchCtx.close();

  // Channels: chat opens on Global; Tab in the open input steps Global → Nearby (Party skipped out of one) → Global, and Party in one;
  // with a slash command's suggestions up it is left to the command layer; Esc closes; with chat closed Tab is Nearby's.
  const cs = () => page.evaluate(() => window.chatState());
  await page.evaluate(() => window.mountChat());
  await tap('KeyT');
  check((await cs()).open && (await cs()).focus && (await cs()).scope === 'global', 'channels: chat opens on Global for a player who never picked a tab');
  check((await page.evaluate(() => localStorage.getItem('ubcsim.chatscope'))) === null, 'channels: the default is not stored as a pick');
  check((await page.evaluate(() => [...document.querySelectorAll('.chat-tab:not(.chat-new)')].map((b) => b.firstChild.textContent).join(','))) === 'Global,Party,Nearby', 'channels: tabs read Global, Party, Nearby');
  check((await cs()).hint, 'channels: the Tab hint shows while the input has focus');
  check((await cs()).placeholder.includes('/ for commands'), 'channels: the placeholder points to / for commands (' + (await cs()).placeholder + ')');
  const rects = [];
  for (const sc of ['global', 'party', 'local', 'global']) {
    await page.evaluate((x) => window.chat.setScope(x), sc);
    rects.push(await page.evaluate(() => window.tabRects()));
  }
  check(rects.every((r) => r === rects[0]), 'channels: picking a tab never moves or resizes any tab (' + rects.join(' / ') + ')');
  await page.evaluate(() => window.chatBlur());
  const nearbyAway = await count('nearby');
  check((await cs()).open && !(await cs()).focus && !(await cs()).hint, 'channels: with chat open but the input unfocused, the Tab hint hides ' + JSON.stringify(await cs()));
  await tap('Tab');
  check((await count('nearby')) === nearbyAway + 1 && (await cs()).scope === 'global', 'channels: with the input unfocused, Tab opens Nearby and the channel stays');
  await page.evaluate(() => window.chatFocus());
  const nearbyBefore = await count('nearby');
  await tap('Tab');
  check((await cs()).scope === 'local' && (await cs()).open && (await cs()).focus, 'channels: Tab steps to Nearby, skipping Party out of a party, and chat stays open');
  check((await count('nearby')) === nearbyBefore, 'channels: Tab in the chat input never reaches Nearby');
  await tap('Tab');
  check((await cs()).scope === 'global', 'channels: Tab wraps to Global');
  await page.evaluate(() => window.chatSet({ party: true }));
  await tap('Tab');
  check((await cs()).scope === 'party', 'channels: in a party Tab steps to Party');
  await page.keyboard.press('Shift+Tab');
  check((await cs()).scope === 'global', 'channels: Shift+Tab steps back');
  await page.evaluate(() => window.chatSet({ value: '/p', suggesting: true }));
  await tap('Tab');
  check((await cs()).scope === 'global' && (await cs()).value === '/p', 'channels: Tab with command suggestions up leaves the channel alone');
  await page.evaluate(() => window.chatSet({ value: 'hey @s', suggesting: 'mention' }));
  await tap('Tab');
  check((await cs()).scope === 'global' && (await cs()).value === 'hey @s', 'channels: Tab with @names up leaves the channel alone');
  await page.evaluate(() => window.chatSet({ value: '/p', suggesting: false }));
  await tap('Tab');
  check((await cs()).scope === 'party', 'channels: Tab on a slash line with no suggestions steps the channel');
  await page.evaluate(() => window.chatSet({ value: '' }));
  await tap('Escape');
  check(!(await cs()).open, 'channels: Esc closes chat');
  await tap('Tab');
  check((await count('nearby')) === nearbyBefore + 1 && (await cs()).scope === 'party', 'channels: with chat closed Tab is Nearby\'s and the channel stays');
  const kept = await page.evaluate(() => localStorage.getItem('ubcsim.chatscope'));
  check(kept === '"party"', 'channels: the channel is kept between sessions (' + kept + ')');

  // Conversation tabs follow the channels in Tab order; picking one is never kept as the channel.
  await page.evaluate(() => { window.chatSet({ party: false }); window.chat.openDm('WESWES1', 'wesley'); window.chat.setScope('local'); });
  await tap('KeyT');
  await tap('Tab');
  check((await cs()).scope === 'dm:WESWES1' && (await cs()).placeholder.startsWith('To wesley'), 'dm tabs: Tab steps from Nearby into a conversation tab ' + JSON.stringify(await cs()));
  await tap('Tab');
  check((await cs()).scope === 'global', 'dm tabs: Tab wraps from the last conversation to Global');
  await page.keyboard.press('Shift+Tab');
  check((await cs()).scope === 'dm:WESWES1', 'dm tabs: Shift+Tab steps back into it');
  check((await page.evaluate(() => localStorage.getItem('ubcsim.chatscope'))) === '"global"', 'dm tabs: a conversation tab is never stored; the last channel picked stays');

  // Input history: Up and Down walk your own lines with the command list closed; with it up, they move its pick.
  await page.evaluate(() => { const c = window.chat; c.history.length = 0; c.remember('hi all'); c.remember('/who'); c.hpos = c.history.length; window.chatSet({ value: 'half typed', suggesting: false }); });
  await tap('ArrowUp');
  check((await cs()).value === '/who', 'history: Up recalls the last line');
  await page.evaluate(() => window.chatSet({ suggesting: true }));
  await tap('ArrowUp');
  check((await cs()).value === 'hi all', 'history: an untouched recalled line keeps walking with the list up');
  await page.evaluate(() => window.chatSet({ value: '/w', suggesting: true }));
  const picks = await count('pick');
  await tap('ArrowDown');
  check((await count('pick')) === picks + 1 && (await cs()).value === '/w', 'history: with the list up on a typed line, Down moves the pick');
  await page.evaluate(() => window.chatSet({ value: 'hi all', suggesting: false }));
  await page.evaluate(() => { window.chat.hpos = 0; window.chat.draft = 'half typed'; });
  await tap('ArrowDown');
  await tap('ArrowDown');
  check((await cs()).value === 'half typed', 'history: Down past the newest restores the draft');
  check(JSON.parse(await page.evaluate(() => localStorage.getItem('ubcsim.chathist'))).join('|') === 'hi all|/who', 'history: kept in localStorage');
  await page.evaluate(() => { window.chatSet({ value: '' }); window.chat.closeDm('WESWES1'); window.chat.setScope('party'); });
  await tap('Escape');

  // The command key: / opens chat with / typed, Esc closes it; the Tips guidebook is on its own key.
  const chats = await count('chat');
  await tap('Slash');
  check((await count('chat')) === chats + 1 && (await cs()).open && (await cs()).focus && (await cs()).value === '/', 'command key: / opens chat with / typed ' + JSON.stringify(await cs()));
  await tap('Slash');
  check((await cs()).value === '//' && (await count('chat')) === chats + 1, 'command key: / in the open input types');
  check((await page.evaluate(() => window.guide())).app !== 'tips', 'command key: / no longer opens the guidebook');
  await page.evaluate(() => window.chatSet({ value: '' }));
  await tap('Escape');
  check(!(await cs()).open, 'command key: Esc closes chat');
  await tap('F2');
  const g = await page.evaluate(() => window.guide());
  check(g.app === 'tips' && g.guide && !(await cs()).open, 'tips key: F2 opens the guidebook, not chat ' + JSON.stringify(g));
} finally {
  await browser.close();
  server.close();
}
if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('onboardkeys-test: ok');
