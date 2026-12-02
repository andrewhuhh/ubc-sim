import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pick, score, REACH } from '../src/core/interact.js';

const me = { x: 0, z: 0 };
const north = { x: 0, z: -1 };
const at = (key, x, z) => ({ key, x, z });

const bike = at('bike', 0, 1.2), npc = at('npc', 0.3, -2);
assert.equal(pick([bike, npc], me, north, null).key, 'npc', 'a faced NPC beats a closer bike behind the player');
assert.equal(pick([bike, npc], me, { x: 0, z: 1 }, null).key, 'bike', 'turning to the bike picks the bike');

const a = at('a', -0.4, -1.5), b = at('b', 0.4, -1.5);
let prev = null, flips = 0;
for (let i = 0; i < 200; i++) {
  const wobble = Math.sin(i * 0.7) * 0.08;
  const dir = { x: Math.sin(wobble), z: -Math.cos(wobble) };
  const got = pick([a, b], me, dir, prev).key;
  if (prev && got !== prev) flips++;
  prev = got;
}
assert.equal(flips, 0, 'near-equal candidates do not flicker while the view wobbles');

const left = { x: -Math.sin(0.6), z: -Math.cos(0.6) };
assert.equal(pick([a, b], me, left, 'b').key, 'a', 'a clearly better candidate still takes over');
assert.equal(pick([a, b], me, north, 'gone').key, pick([a, b], me, north, null).key, 'a stale key falls back to the best');
assert.equal(pick([], me, north, 'a'), null);
assert.ok(score(at('x', 0, -REACH), me, north) > score(at('y', 0, -1), me, north), 'nearer wins when both are faced');

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const prompt = main.slice(main.indexOf('function updatePrompt()'), main.indexOf('\n}\n', main.indexOf('function updatePrompt()')));
assert.match(prompt, /target\?\.prompt/, 'updatePrompt shows the resolved target');
assert.doesNotMatch(prompt, /\.prompt\b(?<!target\?\.prompt)/, 'updatePrompt reads no system prompt directly');
assert.match(main, /K\.is\(e, 'interact'\)[^\n]*!target\?\.act\) return;\n\s*e\.stopImmediatePropagation\(\);\n\s*target\.act\(\);\n\}, true\);/, 'E runs the resolved target in the capture phase, ahead of every system listener');

console.log('interact-check: OK');
