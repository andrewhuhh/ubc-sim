import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pick, score, REACH, BODY, PressHold, PRESS_HOLD, PRESS_INTENT, PRESS_INTENT_TOUCH, stackPrompt } from '../src/core/interact.js';
import { inReach, candidates } from '../src/activities/foraging/fungitarget.js';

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

const player = (key, x, z) => ({ key, x, z, r: BODY, tight: true, yields: true });
const toward = (x, z) => { const l = Math.hypot(x, z); return { x: x / l, z: z / l }; };

const counter = { key: 'counter', x: 0, z: -2.2, r: 0.5 }, between = player('between', 0.1, -1.1);
assert.equal(pick([between, counter], me, north, null).key, 'counter', 'a player standing between you and a counter does not steal it');
assert.equal(pick([between, counter], me, north, 'between').key, 'counter', 'nor while the player was the last target');
assert.equal(pick([between, counter], me, toward(-0.8, -1), null).key, 'counter', 'aiming beside the player still reaches the counter');
assert.equal(pick([player('alone', 0.1, -1.1)], me, north, null).key, 'alone', 'a player you look at with nothing behind is the target');
assert.equal(pick([player('beside', 1.2, 0.2)], me, north, null), null, 'a player you are not looking at is never the target');

const scooter = { key: 'scooter', x: 0, z: -1.4, r: 0.25 }, rider = player('rider', 0.55, -0.4);
assert.equal(pick([rider, scooter], me, north, null).key, 'scooter', 'a scooter ahead beats a player standing next to you');
assert.equal(pick([rider, scooter], me, north, 'rider').key, 'scooter', 'the player loses the scooter even when held');
assert.equal(pick([rider, { ...scooter, x: -0.9, z: 0.6 }], me, north, null).key, 'scooter', 'an unfaced scooter still beats an unfaced player');
assert.equal(pick([rider, { ...scooter, x: -1.2, z: 0.4 }], me, toward(0.55, -0.4), null).key, 'rider', 'looking straight at the player picks them over a scooter behind you');

const rackL = { key: 'L', x: -0.35, z: -1.5, r: 0.25 }, rackR = { key: 'R', x: 0.35, z: -1.2, r: 0.25 };
assert.equal(pick([rackL, rackR], me, toward(-0.35, -1.5), null).key, 'L', 'side by side: the one you look at wins over a nearer neighbour');
assert.equal(pick([rackL, rackR], me, toward(0.35, -1.2), null).key, 'R', 'side by side: turning to the other picks it');
assert.equal(pick([rackL, rackR], me, toward(-0.35, -1.5), 'R').key, 'L', 'side by side: the held one gives way once you look clearly at the other');
prev = null; flips = 0;
for (let i = 0; i < 200; i++) {
  const w = Math.sin(i * 0.7) * 0.06, dir = { x: Math.sin(w), z: -Math.cos(w) };
  const got = pick([rackL, rackR], me, dir, prev).key;
  if (prev && got !== prev) flips++;
  prev = got;
}
assert.ok(flips <= 1, 'side by side: aiming at the gap does not flicker');

const drive = readFileSync(new URL('../src/player/driving.js', import.meta.url), 'utf8');
assert.match(drive, /score\(\{ x: it\.x, z: it\.z, r: it\.T\.W \/ 2 \}, P\.pos, dir\)/, 'vehicles (a scooter rack) are chosen by view, not only by distance');

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const prompt = main.slice(main.indexOf('function updatePrompt()'), main.indexOf('\n}\n', main.indexOf('function updatePrompt()')));
assert.match(prompt, /target\?\.prompt/, 'updatePrompt shows the resolved target');
assert.doesNotMatch(prompt, /\.prompt\b(?<!target\?\.prompt)/, 'updatePrompt reads no system prompt directly');
assert.match(main, /K\.is\(e, 'interact'\)[^\n]*!target\?\.act\) return;\n\s*e\.stopImmediatePropagation\(\);\n\s*if \(target\.hold\) press\.down\(target, performance\.now\(\), !!e\.touch\);\n\s*else target\.act\(\);\n\}, true\);/, 'E runs the resolved target in the capture phase, ahead of every system listener: a press on a target with a hold, else its act at once');

const resolve = main.slice(main.indexOf('function resolveTarget()'), main.indexOf('function placeTarget()'));
assert.match(resolve, /tight: true, yields: true/, 'other players are tight, yielding candidates');
assert.match(resolve, /if \(got && !got\.yields\) return got;\n\s*const place = placeTarget\(\);/, 'a yielding pick (a player) loses to a place target such as a seat, bus stop or elevator');

{
  let taps = 0, holds = 0;
  const tray = { key: 'tray', act: () => taps++, hold: { act: () => holds++, label: 'Hold: sell all' } };
  const press = new PressHold();
  press.down(tray, 0);
  assert.equal(press.step(tray, PRESS_INTENT / 2), 0, 'the ring stays empty until the press is a hold');
  assert.equal(press.intent, false, 'a press shorter than PRESS_INTENT is not yet a hold');
  press.up(tray, PRESS_INTENT / 2)?.();
  assert.deepEqual([taps, holds], [1, 0], 'a release within PRESS_INTENT is a tap');
  assert.equal(PRESS_INTENT, 150, 'a key press counts as a hold after 150 ms');
  assert.equal(PRESS_INTENT_TOUCH, 200, 'a press on the touch pill counts as a hold after 200 ms');
  press.down(tray, 500);
  press.step(tray, 500 + 140);
  assert.equal(press.intent, false, 'a 140 ms key tap is still a tap');
  press.up(tray, 500 + 140)?.();
  assert.deepEqual([taps, holds], [2, 0], 'so it runs the tap');
  press.down(tray, 700, true);
  press.step(tray, 700 + 180);
  assert.equal(press.intent, false, 'a 180 ms touch tap on the pill is still a tap');
  press.up(tray, 700 + 180)?.();
  assert.deepEqual([taps, holds], [3, 0], 'so it runs the tap');
  press.down(tray, 900, true);
  press.step(tray, 900 + PRESS_INTENT_TOUCH);
  assert.equal(press.intent, true, 'at PRESS_INTENT_TOUCH a touch press counts as a hold');
  assert.equal(press.up(tray, 900 + PRESS_INTENT_TOUCH), null, 'and its release cancels');
  press.down(tray, 950);
  assert.equal(press.up(tray, 950 + 170), null, 'a key press of 170 ms (past PRESS_INTENT) cancels: the touch window does not carry over');
  press.down(tray, 1000);
  press.step(tray, 1000 + PRESS_INTENT);
  assert.equal(press.intent, true, 'at PRESS_INTENT the press counts as a hold');
  assert.equal(press.step(tray, 1000 + PRESS_HOLD / 2), 0.5, 'a hold reports its progress for the ring');
  assert.equal(press.up(tray, 1000 + PRESS_HOLD / 2), null, 'a release between PRESS_INTENT and PRESS_HOLD cancels: no tap, no hold');
  assert.equal(press.intent, false, 'and the prompt goes back to rest');
  press.down(tray, 2000);
  press.step(tray, 2000 + PRESS_HOLD);
  press.step(tray, 2000 + PRESS_HOLD + 100);
  press.up(tray, 2000 + PRESS_HOLD + 200)?.();
  assert.deepEqual([taps, holds], [3, 1], 'a hold through PRESS_HOLD runs the hold once and no tap on release');
  press.down(tray, 3000);
  press.step(tray, 3000 + PRESS_HOLD / 2);
  const board = { key: 'board', act: () => taps++, hold: { act: () => holds++ } };
  assert.equal(press.step(board, 3000 + PRESS_HOLD), 0, 'looking at another target ends the press');
  assert.equal(press.up(board, 3000 + PRESS_HOLD), null, 'and its release does nothing');
  press.down(tray, 5000);
  press.cancel();
  assert.equal(press.step(tray, 5000 + PRESS_HOLD), 0, 'a cancelled press (window blur) never fires');
  press.down(tray, 6000);
  assert.equal(press.up({ key: 'tray', act: tray.act }, 6050), null, 'a target that lost its hold mid-press does nothing on release');
  assert.deepEqual([taps, holds], [3, 1]);
  assert.equal(stackPrompt('<kbd>E</kbd> Sell herring · $2.05', 'Hold: sell all ($28.33)'), '<kbd>E</kbd><span class="ui-prompt-stack"><span class="tap">Sell herring · $2.05</span><span class="hold">Hold: sell all ($28.33)</span></span>', 'a hold target stacks its tap line over its hold line beside the key');
  assert.equal(stackPrompt('<kbd>E</kbd> Ride bike', undefined), '<kbd>E</kbd> Ride bike', 'a target without a hold keeps its one-line prompt');
}
{
  const part = (x, z) => [null, { elements: Object.assign(new Array(16).fill(0), { 12: x, 14: z }) }];
  const shroom = (id, x, z, y0 = 0) => ({ id, x, z, y0, spec: { name: id }, parts: [part(x, z), part(x + 0.12, z - 0.05)] });
  const harvested = [];
  const choose = (spawns, dir, prev, blocked) => pick(candidates(inReach(spawns, { ...me, y: 0 }, blocked), '<kbd>E</kbd>', (s) => harvested.push(s.id), (s) => ({ id: s.id })), me, dir, prev);
  const L = shroom('chanterelle', -0.35, -1.3), Rt = shroom('oyster', 0.35, -1.1), behind = shroom('shaggy', 0.1, 0.5);
  const dense = [L, Rt, behind];
  assert.equal(choose(dense, toward(-0.35, -1.3), null).key, L, 'mushrooms: the cluster you face wins over a nearer one behind you');
  assert.equal(choose(dense, toward(0.35, -1.1), L).key, Rt, 'mushrooms: turning to the other cluster retargets it');
  let prev = null, flips = 0;
  for (let i = 0; i < 200; i++) {
    const w = Math.sin(i * 0.9) * 0.06, got = choose(dense, { x: Math.sin(w), z: -Math.cos(w) }, prev?.key).key;
    if (prev && got !== prev.key) flips++;
    prev = { key: got };
  }
  assert.ok(flips <= 1, 'mushrooms: aiming between two clusters does not flicker');
  const got = choose(dense, toward(-0.35, -1.3), null);
  assert.equal(got.prompt, '<kbd>E</kbd> Harvest chanterelle', 'mushrooms: the prompt names the selected cluster');
  assert.deepEqual(got.hl, { object: { id: 'chanterelle' } }, 'mushrooms: the outline is the selected cluster alone');
  got.act();
  assert.deepEqual(harvested, ['chanterelle'], 'mushrooms: E harvests the cluster the prompt and outline named');
  assert.equal(choose([Rt, behind], toward(-0.35, -1.3), L).key, Rt, 'mushrooms: once harvested the pick moves to the next faced cluster');
  assert.equal(choose(dense, toward(-0.35, -1.3), null, (s) => s === L).key, Rt, 'mushrooms: a cluster behind a wall is never the target');
  assert.equal(choose([shroom('far', 0, -2.4)], north, null), null, 'mushrooms: nothing past the existing reach');
  assert.equal(choose([shroom('ledge', 0, -1, 2.5)], north, null), null, 'mushrooms: nothing too far above or below');
  assert.equal(choose([behind], north, null).key, behind, 'mushrooms: a lone cluster at your feet is still reachable without aiming (touch)');
  const resolveFungi = main.slice(main.indexOf('function resolveTarget()'), main.indexOf('function placeTarget()'));
  assert.match(resolveFungi, /for \(const c of fungi\.target\(hint\)\) near\.push\(c\);/, 'mushroom clusters compete in the faced pick');
  assert.doesNotMatch(main, /fungi\.(prompt|act\(\))/, 'no second mushroom path picks its own cluster');
}
console.log('interact-check: OK');
