// The chat key's state table (core/chatkey.js): which keydowns open chat, and that main.js routes it ahead of the
// held screens and the bus board, closing chat leaves the pointer free while one is up, and Play leaves the onboarding first
// (the browser half is tools/onboardkeys-test.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { opensChat } = await import('../src/core/chatkey.js');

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
