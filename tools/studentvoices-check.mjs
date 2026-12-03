import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { studentLine } from '../src/npc/studentvoices.js';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export function resolve(s,c,n){return n(s==="three"?' + JSON.stringify(three) + ':s,c)}'));
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
globalThis.document = new EventTarget();
const { Campus, makeRoster, planDay } = await import('../src/npc/students.js');
const { NavGraph } = await import('../src/npc/navgraph.js');
const data = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url)));
const campus = new Campus(data, new NavGraph(data));
const roster = makeRoster(campus, 340), second = makeRoster(campus, 340);
const activities = new Set(), roles = new Set();
for (const c of roster) {
  const twin = second[c.id];
  assert.equal(c.voice, twin.voice);
  roles.add(c.voice.label);
  assert.ok(c.voice.fits?.(c) ?? true);
  const intro = studentLine(c, {}, null, false);
  assert.ok(intro.includes(c.first));
  const turns = [2, 4, 6, 8].map(greets => studentLine(c, { met: 1, greets }, null, false));
  assert.equal(new Set(turns).size, 4);
  for (const wet of [false, true]) {
    const day = c.id % 7, plan = planDay(campus, c, day, wet);
    assert.deepEqual(plan, planDay(campus, twin, day, wet));
    for (const item of plan.items) {
      activities.add(item.activity);
      if (item.activity === 'class') assert.ok([...c.mwf, ...c.tth].some(k => k.name === item.course && k.place === item.place));
      if (item.activity === 'friends') for (const other of c.group.members) if (other !== c) assert.ok(item.friends.includes(other.first));
      for (const greets of [1, 3, 5]) {
        const line = studentLine(c, { met: 1, greets }, item, true);
        assert.doesNotMatch(line, /undefined|null|\[object/);
        if (item.activity === 'class') assert.ok(line.includes(item.course));
        if (item.activity === 'friends') assert.ok(line.includes(item.friends));
      }
    }
  }
}
assert.deepEqual(activities, new Set(['class', 'friends', 'lunch', 'read', 'gym', 'coffee', 'study', 'home']));
assert.equal(roles.size, 9);
console.log('studentvoices-check: 340 deterministic profiles and wet/dry schedules OK');
