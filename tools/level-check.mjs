// Player levels on screen: the chip text and the 15 m label rule with its hysteresis (src/net/levelrule.js). The wire
// half, that only the server sets a level, is server/test/level.test.js.
import assert from 'node:assert/strict';
import { LEVEL, levelText, levelOnLabel, leadChip } from '../src/net/levelrule.js';

for (const [n, want] of [[1, 'Lv 1'], [5, 'Lv 5'], [23, 'Lv 23'], [99, 'Lv 99'], [100, 'Lv 100'], [7.9, 'Lv 7'], [0, null], [-3, null], [NaN, null], [undefined, null], [null, null], ['5', null]]) assert.equal(levelText(n), want, 'levelText(' + n + ')');

for (const [role, want] of [['admin', 'Dev'], ['mod', 'Mod'], ['helper', 'Helper']]) {
  assert.deepEqual(leadChip(23, role), { text: want, staff: true }, 'a ' + role + ' leads with ' + want + ', not their level');
  assert.deepEqual(leadChip(0, role), { text: want, staff: true }, 'a ' + role + ' with no level still shows ' + want);
}
assert.deepEqual(leadChip(5, null), { text: 'Lv 5', staff: false }, 'a player leads with their level');
assert.deepEqual(leadChip(5, 'player'), { text: 'Lv 5', staff: false }, 'an unknown role is no staff badge');
assert.deepEqual(leadChip(5, 'toString'), { text: 'Lv 5', staff: false }, 'an inherited key is no staff badge');
assert.equal(leadChip(0, null), null, 'no level and no role: no chip');

assert.equal(LEVEL.near, 15);
assert.ok(LEVEL.far > LEVEL.near, 'the drop distance is past the show distance');
assert.equal(levelOnLabel(false, 14.99), true, 'shows inside 15 m');
assert.equal(levelOnLabel(false, 15), false, 'a label that was off stays off at 15 m');
assert.equal(levelOnLabel(false, 16.5), false, 'no flicker on at 16.5 m');
assert.equal(levelOnLabel(true, 16.5), true, 'a shown chip holds through the hysteresis band');
assert.equal(levelOnLabel(true, LEVEL.far), false, 'drops at the far edge');
assert.equal(levelOnLabel(true, 45), false);

let on = false, flips = 0;
for (let i = 0; i < 400; i++) {
  const d = 16 + Math.sin(i / 3) * 0.9;
  const next = levelOnLabel(on, d);
  if (next !== on) flips++;
  on = next;
}
assert.equal(flips, 0, 'a player jittering around 16 m never toggles the chip');

console.log('level-check ok');
