// Chat commands in real browsers (ui/chatcmds.js on the real Chat, net/chat.js, and core/escape.js), with stand-ins for
// the network, social, the party, the Bank, the coin flip and the phone. Checks the key path: / shows the list, Tab
// completes a command and a name, Enter runs it, Esc closes the list and then chat; arrows move the pick; a tap
// completes on touch. The command key (/) in play opens chat with / typed and the list up, and Enter runs what follows. Unknown commands and errors stay in the input with a short line; nothing slash-prefixed reaches
// the room; /pay and /flip only open the Bank form and the profile filled in; names resolve by prefix, ask when
// several match, and never reach a blocked player. Exits non-zero on a failure.
// node tools/chatcmds-test.mjs [--browser chromium|webkit]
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
import { chatCommands } from '/src/ui/chatcmds.js';
import { chatDms } from '/src/ui/chatdms.js';
import { opensChat, chatText } from '/src/core/chatkey.js';
const log = (window.calls = []);
const on = {};
const peer = (code, name) => ({ code, name, state: { x: 10, z: 0 } });
const net = { kind: 'relay', status: 'online', on: (k, fn) => (on[k] = fn), send: (k, v, to, more, extra) => log.push(['send', k, v, more, extra]),
  peers: new Map([[1, peer('LUCAS01', 'Lucas Chan')], [2, peer('SAMSAM1', 'Sam')], [3, peer('SAMSAM2', 'Sam')], [4, peer('BLOCKD1', 'Blocky')], [5, peer('MAYAMA1', 'Maya')]]) };
const safety = { muted: new Set(), reported: new Set(), onMute() {}, isMuted: (c) => safety.muted.has(c), hear() {}, show: (t) => t, mute: (c) => safety.muted.add(c), report: async (c, why) => { log.push(['report', c, why]); return null; } };
const friends = new Map([['LUCAS01', { code: 'LUCAS01', name: 'Lucas Chan' }]]);
const fns = {};
let id = 0;
const social = { code: 'MEMEME1', ready: true, friends, incoming: [], threads: [], online: new Map([['LUCAS01', {}]]),
  listen: (k, fn) => (fns[k] ||= []).push(fn), emit: (k, v) => (fns[k] || []).forEach((fn) => fn(v)), history: (c) => (c === 'JUNJUN2' ? [{ id: 1, from: 'JUNJUN2', to: 'MEMEME1', body: 'old news' }, { id: 2, from: 'MEMEME1', to: 'JUNJUN2', body: 'np' }] : []), markRead: (c) => log.push(['read', c]),
  relation: (c) => (c === 'BLOCKD1' ? 'blocked' : friends.has(c) ? 'friend' : null), isFriend: (c) => friends.has(c), name: (c) => friends.get(c)?.name || null,
  act: async (a, c) => { log.push(['act', a, c]); return null; },
  send: async (c, body) => { log.push(['dm', c, body]); const message = { id: ++id, from: 'MEMEME1', to: c, body }; social.emit('sent', message); return { message }; } };
window.social = social;
const chat = new Chat({ net, players: { say() {}, clearBubbles() {} }, safety, enabled: true, name: () => 'Me', onClose: () => {}, tips: null });
chat.command('p', (t) => (t ? void log.push(['party say', t]) : '/p <text>'));
chatCommands({ chat, social, safety, net, dms: chatDms({ chat, social, tips: null }), people: { dist: (x, z) => Math.hypot(x, z) }, toast: (t) => log.push(['toast', t]), tips: { show: (id) => log.push(['tip', id]) },
  party: { id: null, ready: true, canInvite: true, has: () => false, invite: (c) => log.push(['invite', c]), leave() {} },
  flip: { refuse: () => null }, bank: { compose: (c, k, f) => log.push(['compose', c, k, f]) }, emotes: { ready: () => true, play: (id) => log.push(['emote', id]) },
  call: (c) => log.push(['call', c]), ping: () => log.push(['ping']), profile: (p) => log.push(['profile', p]), phone: (a) => log.push(['phone', a]) });
addEventListener('keydown', (e) => {
  if (!opensChat(e, true) || !chat.open(chatText(e))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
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
  const input = page.locator('#chat-input');
  const list = page.locator('.chat-cmds');
  const val = () => input.inputValue();
  const shown = () => list.isVisible();
  const rows = () => page.locator('.chat-cmds .cc-row b').allTextContents();
  const calls = () => page.evaluate(() => window.calls);
  const isOpen = () => page.evaluate(() => window.chat.isOpen);
  const lastLine = () => page.evaluate(() => document.querySelector('#chat-log li:last-child')?.textContent || '');
  const fresh = async () => {
    await page.evaluate(() => { window.chat.close(); window.chat.open(); window.chat.mine.n = window.chat.mine.cap; window.chat.recent = []; window.calls.length = 0; });
  };
  const sent = async () => (await calls()).filter((c) => c[0] === 'send');

  await fresh();
  await input.type('/');
  check(await shown(), tag + ': / shows the command list');
  check((await rows()).includes('/msg') && (await rows()).includes('/pay'), tag + ': the list has /msg and /pay');
  check((await page.locator('.chat-cmds .cc-args').first().textContent()).length > 0, tag + ': rows carry their usage');

  if (!touch) {
    await input.type('fri');
    check(JSON.stringify(await rows()) === '["/friend"]', tag + ': typing filters the list');
    await page.keyboard.press('Tab');
    check((await val()) === '/friend ', tag + ': Tab completes the command');
    check(await isOpen(), tag + ': Tab keeps chat open');
    await input.type('luc');
    await page.keyboard.press('Tab');
    check((await val()) === '/friend Lucas Chan ', tag + ': Tab completes a name');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'act' && c[1] === 'add' && c[2] === 'LUCAS01') === false, tag + ': /friend on a friend sends nothing');
    check((await isOpen()) && /Already friends/.test(await lastLine()), tag + ': /friend on a friend says so and stays open');
    check(!(await sent()).length, tag + ': nothing reached the room');

    await fresh();
    await input.type('/friend maya');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'act' && c[1] === 'add' && c[2] === 'MAYAMA1'), tag + ': Enter runs /friend through social.act');
    check(!(await isOpen()), tag + ': a command that ran closes chat');

    await page.evaluate(() => { window.chat.close(); document.activeElement?.blur(); window.calls.length = 0; });
    await page.keyboard.press('Slash');
    check((await isOpen()) && (await val()) === '/' && (await shown()), tag + ': / in play opens chat with / typed and the list up');
    check(await page.evaluate(() => document.activeElement === document.getElementById('chat-input') && document.activeElement.selectionStart === 1), tag + ': the caret sits after the /');
    await input.type('friend maya');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    check((await calls()).some((c) => c[0] === 'act' && c[1] === 'add' && c[2] === 'MAYAMA1') && !(await isOpen()), tag + ': Enter runs the command typed after /');
    await page.keyboard.press('Slash');
    check((await isOpen()) && (await shown()), tag + ': / opens it again');
    await page.keyboard.press('Escape');
    check(!(await shown()) && (await isOpen()), tag + ': Esc closes the list first');
    await page.keyboard.press('Escape');
    check(!(await isOpen()), tag + ': the next Esc closes chat');
    await page.keyboard.press('KeyT');
    check((await isOpen()) && (await val()) === '' && !(await shown()), tag + ': T still opens chat empty');
    await page.keyboard.press('Slash');
    check((await val()) === '/' && (await isOpen()), tag + ': / in the open input types, it never reopens');

    await fresh();
    await input.type('/');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    const second = await val();
    check(second !== '/help' && second.startsWith('/'), tag + ': arrows move the pick (' + second.trim() + ')');

    await fresh();
    await input.type('/w');
    check(await shown(), tag + ': list up before Esc');
    await page.keyboard.press('Escape');
    check(!(await shown()) && (await isOpen()), tag + ': Esc closes the list, chat stays open');
    const scope = await page.evaluate(() => window.chat.scope);
    await page.keyboard.press('Tab');
    check((await val()) === '/w' && (await page.evaluate(() => window.chat.scope)) !== scope && (await isOpen()), tag + ': with the list closed, Tab steps the chat channel instead');
    await page.evaluate((s) => window.chat.setScope(s), scope);
    await page.keyboard.press('Escape');
    check(!(await isOpen()), tag + ': the next Esc closes chat');

    await fresh();
    await page.evaluate(() => { const c = window.chat; c.history.length = 0; c.remember('first line'); c.remember('/who'); c.remember('/who'); c.hpos = c.history.length; });
    check((await page.evaluate(() => window.chat.history.length)) === 2, tag + ': a repeated line is kept once');
    await input.type('draft');
    await page.keyboard.press('ArrowUp');
    check((await val()) === '/who' && (await shown()), tag + ': Up recalls the last line (the list comes up for a command)');
    await page.keyboard.press('ArrowUp');
    check((await val()) === 'first line', tag + ': Up again walks back past the list while the recalled line is untouched');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    check((await val()) === 'draft', tag + ': Down past the newest brings the draft back');
    await fresh();
    await input.type('/');
    await page.keyboard.press('ArrowDown');
    check((await val()) === '/' && (await shown()), tag + ': with the list up, Down moves its pick, not history');
    await page.keyboard.press('Escape');
    check(!(await sent()).length, tag + ': nothing reached the room');
  } else {
    await page.locator('.chat-cmds .cc-row', { hasText: '/profile' }).tap();
    check((await val()) === '/profile ', tag + ': a tap completes the command');
    check(await isOpen(), tag + ': the tap keeps chat open');
    await input.type('ma');
    await page.locator('.chat-cmds .cc-row', { hasText: 'Maya' }).tap();
    check((await val()) === '/profile Maya ', tag + ': a tap completes a name');
  }

  const line = async (text) => {
    await fresh();
    await input.fill(text);
    await input.press('Enter');
    await page.waitForTimeout(50);
    return { calls: await calls(), open: await isOpen(), line: await lastLine(), value: await val() };
  };
  let r = await line('/zzz hello');
  check(r.open && /Unknown command \/zzz/.test(r.line) && r.value === '/zzz hello' && !r.calls.some((c) => c[0] === 'send'), tag + ': an unknown command errors inline, stays open and never reaches the room');
  r = await line('/');
  check(r.open && !r.calls.some((c) => c[0] === 'send'), tag + ': a bare / never reaches the room');
  r = await line('/p');
  check(r.open && !r.calls.some((c) => c[0] === 'send'), tag + ': /p with no text never reaches the room');
  r = await line('hello all');
  check(r.calls.some((c) => c[0] === 'send' && c[1] === 'chat' && c[2] === 'hello all' && c[4] === undefined), tag + ': a plain line still reaches the room, naming nobody');

  // @mentions: names from the channel's known players, duplicates told apart by code, typed names only when unique.
  await page.evaluate(() => window.chat.setScope('local'));
  await fresh();
  await input.type('hey @sa');
  check(JSON.stringify(await rows()) === '["Sam","Sam"]' && (await page.locator('.chat-cmds .cc-row small').allTextContents()).join() === 'SAMSAM1,SAMSAM2', tag + ': @ lists the players nearby, duplicates with their code');
  if (!touch) {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
  } else await page.locator('.chat-cmds .cc-row').nth(1).tap();
  check((await val()) === 'hey @Sam ' && (await page.evaluate(() => window.chat.scope)) === 'local', tag + ': picking a name fills it in and keeps the channel');
  await input.type('look');
  await input.press('Enter');
  await page.waitForTimeout(50);
  let said = (await calls()).find((c) => c[0] === 'send' && c[1] === 'chat');
  check(said?.[2] === 'hey @Sam look' && JSON.stringify(said[4]) === '["SAMSAM2"]', tag + ': the picked Sam is the one named (' + JSON.stringify(said) + ')');
  r = await line('@maya and @Lucas Chan, fish?');
  said = r.calls.find((c) => c[0] === 'send');
  check(JSON.stringify(said?.[4]?.slice().sort()) === '["LUCAS01","MAYAMA1"]', tag + ': typed names that only one player has are named, spaces and all (' + JSON.stringify(said?.[4]) + ')');
  r = await line('@Sam hi');
  check(r.calls.find((c) => c[0] === 'send')?.[4] === undefined, tag + ': a typed name two players share names nobody');
  r = await line('@Blocky @Me @everyone @Mayan hi');
  check(r.calls.find((c) => c[0] === 'send')?.[4] === undefined, tag + ': blocked players, yourself, @everyone and a longer word name nobody');
  await fresh();
  await input.type('@Blo');
  check(!(await shown()), tag + ': a blocked player is never offered');
  await page.evaluate(() => window.chat.setScope('global'));
  await fresh();
  await input.type('@');
  check(JSON.stringify(await rows()) === '["Lucas Chan"]', tag + ': Global offers online friends only, never everyone nearby (' + JSON.stringify(await rows()) + ')');
  await page.evaluate(() => window.chat.setScope('local'));

  // The recipient: only a line the server flagged and that names you is highlighted, as text.
  const shownLine = (text, more) => page.evaluate(([t, m]) => {
    window.on.chat(t, 7, { name: 'Zed', code: 'ZEDZED1' }, m);
    const li = document.querySelector('#chat-log li:last-child');
    return { mention: li.classList.contains('mention'), marks: [...li.querySelectorAll('mark')].map((x) => x.textContent), tags: [...li.querySelectorAll(':scope > :not(.scope), :scope > :not(.scope) *')].map((x) => x.tagName).join(), text: li.textContent };
  }, [text, more]);
  let got = await shownLine('@me over here, @Me!', 1);
  check(got.mention && got.marks.join() === '@me,@Me', tag + ': a flagged line naming you is highlighted (' + JSON.stringify(got) + ')');
  got = await shownLine('@Me look', undefined);
  check(!got.mention && !got.marks.length, tag + ': the same words unflagged are not (a bystander, or typed at another Me)');
  got = await shownLine('@Meadow is here', 1);
  check(!got.mention && !got.marks.length, tag + ': a flag on a line that doesn\'t name you highlights nothing');
  got = await shownLine('<img src=x onerror=alert(1)> @Me', 1);
  check(got.mention && got.tags === 'B,MARK' && got.text.includes('<img'), tag + ': markup in a mention line stays text (' + got.tags + ')');

  r = await line('/pay lucas 12.50 lunch');
  check(r.calls.some((c) => c[0] === 'compose' && c[1] === 'LUCAS01' && c[3].c === 1250 && c[3].memo === 'lunch') && r.calls.some((c) => c[0] === 'phone' && c[1] === 'bank') && !r.open, tag + ': /pay opens the Bank form filled in');
  r = await line('/pay maya 5');
  check(r.open && /Friends only/.test(r.line) && !r.calls.some((c) => c[0] === 'compose'), tag + ': /pay to a non-friend errors');
  r = await line('/flip lucas 5');
  check(r.calls.some((c) => c[0] === 'profile' && c[1].code === 'LUCAS01' && c[1].wager === 500), tag + ': /flip opens the profile with the stake filled in');
  r = await line('/msg lucas chan see you at the nest');
  check(r.calls.some((c) => c[0] === 'dm' && c[1] === 'LUCAS01' && c[2] === 'see you at the nest') && !r.calls.some((c) => c[0] === 'send'), tag + ': /msg sends a DM, not a room line');
  check((await page.evaluate(() => window.chat.scope)) === 'dm:LUCAS01' && (await page.locator('#chat-log li.dm.self', { hasText: 'see you at the nest' }).count()) === 1, tag + ': /msg opens the conversation tab and the line shows there');
  r = await line('/msg maya');
  check(r.open && r.value === '' && !r.calls.some((c) => c[0] === 'dm') && (await page.evaluate(() => window.chat.scope)) === 'dm:MAYAMA1', tag + ': /msg with no text opens the tab and keeps chat open');
  r = await line('hey maya');
  check(r.calls.some((c) => c[0] === 'dm' && c[1] === 'MAYAMA1' && c[2] === 'hey maya') && !r.calls.some((c) => c[0] === 'send'), tag + ': a line in a conversation tab is a DM, not a room line');
  check(JSON.stringify(await page.locator('.chat-tab').evaluateAll((b) => b.map((x) => x.dataset.scope || x.textContent))) === '["global","party","local","dm:LUCAS01","dm:MAYAMA1","+"]', tag + ': conversation tabs follow Global, Party and Nearby, then +');
  await page.evaluate(() => {
    window.social.threads.unshift({ code: 'SAMSAM1', name: 'Sam', unread: 2 });
    window.social.emit('message', { id: 99, from: 'SAMSAM1', to: 'MEMEME1', name: 'Sam', body: 'yo' });
  });
  check((await page.locator('.chat-tab[data-scope="dm:SAMSAM1"] .chat-n').textContent()) === '2', tag + ': an inbound DM opens its tab with the unread count');
  r = await line('/ms hi');
  check(r.open && /did you mean \/msg/.test(r.line), tag + ': /ms suggests /msg');
  await fresh();
  if (!touch) {
    await page.evaluate(() => window.chat.setScope('local'));
    await page.keyboard.press('Tab');
    check((await page.evaluate(() => window.chat.scope)) === 'dm:LUCAS01', tag + ': Tab steps from Nearby into the conversation tabs');
    await page.locator('.chat-tab[data-scope="dm:MAYAMA1"]').click({ button: 'middle' });
    check(!(await page.locator('.chat-tab[data-scope="dm:MAYAMA1"]').count()), tag + ': a middle click closes a conversation tab');
  }
  await page.locator('.chat-tab[data-scope="dm:LUCAS01"] .chat-shut').click();
  check(!(await page.locator('.chat-tab[data-scope="dm:LUCAS01"]').count()) && !(await page.evaluate(() => window.chat.scope)).startsWith('dm:LUCAS01'), tag + ': × closes a conversation tab');

  // Incoming DMs read "Name to You: text"; /r in a tab answers that tab. The /r hint shows only for a DM that lands
  // while Global, Party or Nearby is read, there and visible, once per device ever (ui/tipshown.js); never in a conversation tab.
  const inbox = (from, name, body) => page.evaluate(([f, n, b]) => window.social.emit('message', { id: Math.random(), from: f, to: 'MEMEME1', name: n, body: b }), [from, name, body]);
  const tabLines = (code) => page.evaluate((c) => [...document.querySelectorAll('#chat-log li[data-ch="dm:' + c + '"]')].map((li) => li.textContent), code);
  const hintLines = () => page.evaluate(() => [...document.querySelectorAll('#chat-log li.hint')].map((li) => ({ ch: li.dataset.ch, text: li.textContent, shown: getComputedStyle(li).display !== 'none' })));
  await page.evaluate(() => window.chat.closeDm('SAMSAM1'));
  await page.evaluate(() => window.chat.openDm('SAMSAM1', 'Sam'));
  await page.evaluate(() => window.chat.setScope('dm:SAMSAM1'));
  await inbox('SAMSAM1', 'Sam', 'yo');
  await inbox('SAMSAM1', 'Sam', 'you there?');
  check(JSON.stringify(await tabLines('SAMSAM1')) === '["Sam to You: yo","Sam to You: you there?"]', tag + ': incoming DMs read "Sam to You", with no hint in Sam\'s own tab (' + JSON.stringify(await tabLines('SAMSAM1')) + ')');
  check(!(await hintLines()).length, tag + ': a DM read in its own tab shows no /r hint anywhere');
  check((await page.locator('#chat-log li[data-ch="dm:SAMSAM1"] b.who').first().textContent()) === 'Sam' && (await page.locator('#chat-log li[data-ch="dm:SAMSAM1"] b.you').first().textContent()) === 'You', tag + ': the sender\'s name still opens its menu and You is marked');
  await page.evaluate(() => window.chat.setScope('global'));
  await inbox('MAYAMA1', 'Maya', 'hi from maya');
  let hs = await hintLines();
  check(hs.length === 1 && hs[0].ch === 'global' && hs[0].text === 'Type /r to reply' && hs[0].shown, tag + ': a DM landing in Global shows the /r hint once, in Global (' + JSON.stringify(hs) + ')');
  check(!(await tabLines('MAYAMA1')).includes('Type /r to reply'), tag + ': the hint is not in Maya\'s tab');
  await page.evaluate(() => window.chat.setScope('dm:MAYAMA1'));
  check(!(await hintLines()).some((h) => h.shown), tag + ': opening Maya\'s tab hides the hint');
  await page.evaluate(() => window.chat.setScope('local'));
  await inbox('SAMSAM1', 'Sam', 'still there?');
  await inbox('MAYAMA1', 'Maya', 'and again');
  check((await hintLines()).length === 1, tag + ': later DMs in another channel never show it a second time');
  for (const sc of ['dm:SAMSAM1', 'global', 'dm:MAYAMA1', 'dm:SAMSAM1']) await page.evaluate((s) => window.chat.setScope(s), sc);
  check((await hintLines()).length === 1, tag + ': switching tabs adds no hint');
  r = await line('/r on my way');
  check(r.calls.some((c) => c[0] === 'dm' && c[1] === 'SAMSAM1' && c[2] === 'on my way'), tag + ': /r in Sam\'s tab answers Sam, though Maya wrote last');
  await page.evaluate(() => window.chat.setScope('global'));
  r = await line('/r ok');
  check(r.calls.some((c) => c[0] === 'dm' && c[1] === 'MAYAMA1'), tag + ': /r outside a conversation tab answers whoever wrote last');
  await inbox('SAMSAM1', 'Sam', 'cool');
  check((await hintLines()).length === 1 && (await tabLines('SAMSAM1')).includes('You to Sam: on my way'), tag + ': after your reply, Sam\'s next message brings no new hint');
  const mine = await page.evaluate(() => {
    const li = [...document.querySelectorAll('#chat-log li.self[data-ch="dm:SAMSAM1"]')].pop(), b = [...li.querySelectorAll('b')];
    return { you: b[0]?.className === 'you' && b[0].textContent === 'You', who: b[1]?.className === 'who' && b[1].dataset.code === 'SAMSAM1' && b[1].textContent === 'Sam', badge: !!li.querySelector('.dev') };
  });
  check(mine.you && mine.who && !mine.badge, tag + ': your own DM reads "You to Sam", You marked and Sam opening its menu (' + JSON.stringify(mine) + ')');
  await page.evaluate(() => { window.chat.closeDm('MAYAMA1'); window.chat.openDm('JUNJUN2', 'Jun'); });
  check(JSON.stringify(await tabLines('JUNJUN2')) === '["Jun to You: old news","You to Jun: np"]', tag + ': history shown in a new tab reads the same, yours as "You to Jun", with no hint (' + JSON.stringify(await tabLines('JUNJUN2')) + ')');
  await page.evaluate(() => window.chat.closeDm('JUNJUN2'));
  await page.evaluate(() => window.chat.setScope('global'));
  r = await line('/msg sa hi');
  check(r.open && /Which one/.test(r.line), tag + ': an ambiguous name asks');
  await page.waitForTimeout(20);
  check(JSON.stringify(await rows()) === '["Sam","Sam"]', tag + ': the pick list shows both');
  r = await line('/msg blocky hi');
  check(r.open && !r.calls.some((c) => c[0] === 'dm'), tag + ': a blocked player never resolves');
  r = await line('/msg BLOCKD1 hi');
  check(r.open && !r.calls.some((c) => c[0] === 'dm'), tag + ': a blocked friend code never resolves');
  r = await line('/report maya spam');
  await page.waitForTimeout(50);
  check((await calls()).some((c) => c[0] === 'report' && c[1] === 'MAYAMA1' && c[2].reason === 'spam'), tag + ': /report sends with its reason');
  r = await line('/report maya');
  check(r.open && /Reason/.test(r.line) && !r.calls.some((c) => c[0] === 'report'), tag + ': /report needs a reason');
  r = await line('/dance');
  check(r.calls.some((c) => c[0] === 'emote' && c[1] === 'dance'), tag + ': /dance plays the emote');
  r = await line('/party invite maya');
  check(r.calls.some((c) => c[0] === 'invite' && c[1] === 'MAYAMA1'), tag + ': /party invite invites');
  r = await line('/who');
  check(/Within/.test(await page.evaluate(() => document.querySelector('#chat-log').textContent)) && !r.calls.some((c) => c[0] === 'send'), tag + ': /who lists without reaching the room');
  r = await line('/ping');
  await page.waitForTimeout(20);
  check((await calls()).some((c) => c[0] === 'ping'), tag + ': /ping pings after chat closes');

  // The /r hint was shown once on this device: after a reload, a DM landing in Global shows none.
  await page.reload();
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => { window.chat.setScope('global'); window.chat.open(); });
  await inbox('MAYAMA1', 'Maya', 'back again');
  check(!(await hintLines()).length && (await page.evaluate(() => JSON.parse(localStorage.getItem('ubcsim.tipshown'))?.['chat-reply'])) === 1, tag + ': after a reload the /r hint never shows again');
  await browser.close();
}

const browsers = [['chromium', chromium], ['webkit', webkit]].filter(([n]) => !only || n === only);
for (const [name, launcher] of browsers) {
  await run(name, launcher, false);
  await run(name, launcher, true);
}
server.close();
console.log(failed ? 'chatcmds-test: ' + failed + ' failed' : 'chatcmds-test: ok');
process.exit(failed ? 1 : 0);
