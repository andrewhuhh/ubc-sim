// The chat key's state table (core/chatkey.js): which keydowns open chat, and that main.js routes it ahead of the
// held screens and the bus board, closing chat leaves the pointer free while one is up, and Play leaves the onboarding first
// (the browser half is tools/onboardkeys-test.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { opensChat, chatTab, stepScope } = await import('../src/core/chatkey.js');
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
];
for (const [name, e, playing, want] of rows) assert.equal(opensChat(e, playing), want, name);

// Tab in the open chat input: slash-command suggestions take it, otherwise it steps the channel (Shift steps back).
const tab = (o = {}) => ({ key: 'Tab', repeat: false, shiftKey: false, ...o });
const tabs = [
  ['Tab on a line', tab(), { value: 'hi' }, 1],
  ['Shift+Tab', tab({ shiftKey: true }), { value: '' }, -1],
  ['Tab on /p with suggestions showing: completes', tab(), { value: '/p', completing: true }, 'complete'],
  ['Tab on /p with no suggestions: steps the channel', tab(), { value: '/p', completing: false }, 1],
  ['Tab with suggestions but no slash: steps the channel', tab(), { value: 'hi', completing: true }, 1],
  ['held Tab repeats', tab({ repeat: true }), { value: '' }, null],
  ['Alt+Tab', tab({ altKey: true }), {}, null],
  ['another key', { key: 'Enter' }, {}, null],
];
for (const [name, e, ctx, want] of tabs) assert.equal(chatTab(e, ctx), want, name);
const S = CHAT.scopes;
assert.deepEqual(S, ['local', 'party', 'global']);
assert.equal(stepScope(S, 'local', 1, true), 'party', 'Local → Party in a party');
assert.equal(stepScope(S, 'local', 1, false), 'global', 'Local → Global, skipping Party out of one');
assert.equal(stepScope(S, 'global', 1, false), 'local', 'Global wraps to Local');
assert.equal(stepScope(S, 'local', -1, true), 'global', 'Shift+Tab from Local wraps to Global');
assert.equal(stepScope(S, 'party', 1, false), 'global', 'from Party picked out of a party, Tab moves on');
assert.equal(stepScope(S, 'global', -1, false), 'local', 'Shift+Tab skips Party out of one');
const chat = readFileSync('src/net/chat.js', 'utf8');
assert.ok(/chatTab\(e, \{ value: this\.input\.value, completing: !!this\.completing\?\.\(\) \}\)/.test(chat), 'the chat input asks chatTab, with the command layer\'s completing()');
assert.ok(chat.indexOf("e.stopPropagation();") < chat.indexOf('chatTab(e'), 'Tab in the chat input never reaches the Nearby key');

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

console.log('chat-check: ok');
