// The chat key's state table (core/chatkey.js): which keydowns open chat, and that main.js routes it ahead of the
// held screens and the bus board, closing chat leaves the pointer free while one is up, and Play leaves the onboarding first
// (the browser half is tools/onboardkeys-test.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { opensChat, chatText, chatTab, stepScope, CHAT_TABS } = await import('../src/core/chatkey.js');
const { CHAT } = await import('../src/net/protocol.js');

const body = { tagName: 'BODY', closest: () => null };
const button = { tagName: 'BUTTON', closest: () => ({}) };
const field = (tagName) => ({ tagName, closest: () => null });
const key = (code, o = {}) => ({ code, key: code === 'KeyT' ? 't' : code, repeat: false, target: body, ...o });

const rows = [
  ['gameplay, T', key('KeyT'), true, true],
  ['gameplay, Enter', key('Enter'), true, true],
  ['gameplay, numpad Enter', key('NumpadEnter'), true, true],
  ['held screen or bus board (focus on the page), T', key('KeyT'), true, true],
  ['held screen, T with a button focused', key('KeyT', { target: button }), true, true],
  ['held screen, Enter with a button focused: presses the button', key('Enter', { target: button }), true, false],
  ['chat input focused, T: types', key('KeyT', { target: field('INPUT') }), true, false],
  ['chat input focused, Enter: sends (chat handles it)', key('Enter', { target: field('INPUT') }), true, false],
  ['a text area focused', key('KeyT', { target: field('TEXTAREA') }), true, false],
  ['held key repeats', key('KeyT', { repeat: true }), true, false],
  ['title, loading or onboarding', key('KeyT'), false, false],
  ['another key', key('KeyY'), true, false],
  ['gameplay, /', key('Slash'), true, true],
  ['held screen, / with a button focused', key('Slash', { target: button }), true, true],
  ['chat input focused, /: types', key('Slash', { target: field('INPUT') }), true, false],
  ['a text area focused, /', key('Slash', { target: field('TEXTAREA') }), true, false],
  ['/ repeats', key('Slash', { repeat: true }), true, false],
  ['/ on the title, loading or onboarding', key('Slash'), false, false],
  ['the Tips key never opens chat', key('F2'), true, false],
];
for (const [name, e, playing, want] of rows) assert.equal(opensChat(e, playing), want, name);
assert.equal(chatText(key('Slash')), '/', 'the command key opens chat with / typed');
assert.equal(chatText(key('KeyT')), '', 'the chat key opens it empty');
assert.equal(chatText(key('Enter')), '', 'Enter opens it empty');

// Tab in the open chat input: slash-command suggestions take it, otherwise it steps the channel (Shift steps back).
const tab = (o = {}) => ({ key: 'Tab', repeat: false, shiftKey: false, ...o });
const tabs = [
  ['Tab on a line', tab(), { value: 'hi' }, 1],
  ['Shift+Tab', tab({ shiftKey: true }), { value: '' }, -1],
  ['Tab on /p with suggestions showing: completes', tab(), { value: '/p', completing: true }, 'complete'],
  ['Tab on /p with no suggestions: steps the channel', tab(), { value: '/p', completing: false }, 1],
  ['Tab with suggestions but no slash: steps the channel', tab(), { value: 'hi', completing: true }, 1],
  ['Tab with @mention names showing: completes', tab(), { value: 'hi @sa', completing: 'mention' }, 'complete'],
  ['Tab on an @ with no names showing: steps the channel', tab(), { value: 'hi @zz', completing: false }, 1],
  ['held Tab repeats', tab({ repeat: true }), { value: '' }, null],
  ['Alt+Tab', tab({ altKey: true }), {}, null],
  ['another key', { key: 'Enter' }, {}, null],
];
for (const [name, e, ctx, want] of tabs) assert.equal(chatTab(e, ctx), want, name);
const chat_src = () => readFileSync('src/net/chat.js', 'utf8');
const S = CHAT_TABS;
assert.deepEqual(S, ['global', 'party', 'local'], 'tabs run Global, Party, Nearby (scope local)');
assert.deepEqual([...S].sort(), [...CHAT.scopes].sort(), 'the tabs are exactly the server scopes');
assert.equal(stepScope(S, 'global', 1, true), 'party', 'Global → Party in a party');
assert.equal(stepScope(S, 'global', 1, false), 'local', 'Global → Nearby, skipping Party out of one');
assert.equal(stepScope(S, 'local', 1, false), 'global', 'Nearby wraps to Global');
assert.equal(stepScope(S, 'global', -1, true), 'local', 'Shift+Tab from Global wraps to Nearby');
assert.equal(stepScope(S, 'party', 1, false), 'local', 'from Party picked out of a party, Tab moves on');
assert.equal(stepScope(S, 'local', -1, false), 'global', 'Shift+Tab skips Party out of one');
assert.match(chat_src(), /: 'global';/, 'a player who never picked a tab starts on Global');
assert.match(chat_src(), /local: 'Nearby'/, 'the local scope shows as Nearby');
const chat = chat_src();
assert.ok(/chatTab\(e, \{ value: this\.input\.value, completing: this\.completing\?\.\(\) \|\| false \}\)/.test(chat), 'the chat input asks chatTab, with the command layer\'s completing()');
assert.ok(chat.indexOf("e.stopPropagation();") < chat.indexOf('chatTab(e'), 'Tab in the chat input never reaches the Nearby key');
assert.match(chat, /stepScope\(this\.order\(\), /, 'Tab steps through the conversation tabs too');
assert.match(chat, /return \[\.\.\.SCOPES, \.\.\.this\.dms\.map/, 'conversation tabs come after Global, Party and Nearby');
assert.match(chat, /const DM_TABS = 4;/, 'at most four conversation tabs');
assert.match(chat, /if \(isDm\(scope\)\) \{[^}]*\} else \{\n\s+this\.unread\[scope\] = 0;\n\s+store\.set\('chatscope', scope\);/, 'only a channel is kept as the pick, never a conversation');
assert.match(chat, /const HISTORY = 50;/, 'about 50 lines of input history');
assert.ok(chat.indexOf('this.walk(e, true) || this.keys?.(e) || this.walk(e)') > 0, 'an untouched recalled line walks ahead of the command list, which takes the arrows before history');
assert.match(chat, /mention\(li, text\) \{/, 'a mention highlights through text nodes');
assert.ok(!/innerHTML/.test(chat.slice(chat.indexOf('mention(li, text) {'), chat.indexOf('mention(li, text) {') + 1200)), 'the mention highlight never writes markup');
const { cleanMentions } = await import('../src/net/protocol.js');
assert.deepEqual(cleanMentions(['ABCDEF2', 'abcdef2', 'MEMEME2', 'nope', 7, 'QWERTY2', 'ZXCVBN2'], 'MEMEME2', '@x'), ['ABCDEF2'], 'mentions: codes only, deduped, never yourself, within CHAT.mentions');
assert.deepEqual(cleanMentions(['ABCDEF2'], null, 'no at'), [], 'mentions: none without an @');
assert.deepEqual(cleanMentions('ABCDEF2', null, '@x'), [], 'mentions: not a list, none');
const dms = readFileSync('src/ui/chatdms.js', 'utf8');
assert.match(dms, /social\.send\(who\.code, text\)/, 'a DM from chat goes through social.send, like Messages');
assert.ok(!/\bcall\(|fetch\(|conversation\(/.test(dms), 'conversation tabs never fetch: they show what social already holds');

const main = readFileSync('src/main.js', 'utf8');
const chatAt = main.indexOf('opensChat(e,'), heldAt = main.indexOf('held.keydown(e)'), busAt = main.indexOf('if (busStops.open) return;');
assert.ok(chatAt > 0 && chatAt < heldAt && chatAt < busAt, 'the chat listener runs ahead of the held screens and the bus board');
assert.ok(/onChatClose: lockIfFree\b/.test(main), 'closing chat relocks only through lockIfFree');
assert.match(main, /function lockIfFree\(\) \{\n {2}if \(state === 'play' && !busStops\.open && !held\?\.active/, 'lockIfFree leaves the pointer free while a screen or the bus board is up');
const start = main.slice(main.indexOf('function start('), main.indexOf('\n}\n', main.indexOf('function start(')));
const leaveAt = start.indexOf("if (phone.screen === 'onboard') phone.lockscreen();"), playAt = start.indexOf("setState('play')");
assert.ok(leaveAt > 0 && leaveAt < playAt, "start() leaves the onboarding screen before play, or the phone keeps eating Enter (Quick start) and T stays shut (AGA-220)");
assert.match(main, /opensChat\(e, state === 'play' && phone\.screen !== 'onboard'\)/, 'the chat key waits for the onboarding to close');
const test = readFileSync('tools/onboardkeys-test.mjs', 'utf8');
assert.ok(test.includes("if (phone.screen === 'onboard') phone.lockscreen();\n  state = 'play';"), 'tools/onboardkeys-test.mjs plays through the same start() steps as main.js');
assert.match(main, /social\.listen\('message', \(m\) => \{ if \(!messages\.viewing\(m\.from\) && !mp\.chat\.shows\(\)\) notices\.post\(messageNote/, 'the inbound DM toast shows only where chat can\'t');

console.log('chat-check: ok');
