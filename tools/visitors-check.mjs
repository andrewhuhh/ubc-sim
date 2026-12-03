import assert from 'node:assert/strict';
import { register } from 'node:module';
import { VISITOR_ROLES, walkingKind, walkingParty } from '../src/npc/visitordata.js';

function kindsAt(hour, wet) {
  return new Set(Array.from({ length: 1000 }, (_, i) => walkingKind(hour, wet, () => i / 1000)));
}

const night = kindsAt(2, false), day = kindsAt(12, false);
assert.deepEqual(night, new Set(['commuter', 'dog', 'neighbour']));
assert(day.has('sketcher') && !kindsAt(12, true).has('sketcher'));
assert(day.has('tour') && !kindsAt(20, false).has('tour'));
const roles = new Set(['ball', 'tag', 'watcher']);
for (const kind of day) for (const roll of [0, 0.5, 0.99]) {
  const party = walkingParty(kind, () => roll);
  const names = party.map((m) => m.role);
  if (kind === 'tour') assert.deepEqual(names, ['applicant', 'tourParent']);
  if (kind === 'teens') assert(party.length >= 2 && names.every((name) => name === 'teenFriend'));
  if (names.includes('familyKid')) assert(names.includes('parent'));
  for (const { role, pose } of party) {
    assert.equal(role === 'walker', pose === 4);
    assert.equal(role === 'stroller', pose === 3);
    roles.add(role);
  }
}
assert.deepEqual(roles, new Set(Object.keys(VISITOR_ROLES)));
for (const [role, { ages, talk, ambient }] of Object.entries(VISITOR_ROLES)) {
  assert(ages.every((age) => ['kid', 'teen', 'adult', 'elder'].includes(age)));
  assert(new Set(talk).size >= 7 && new Set(ambient).size >= 3, role);
  if (role !== 'walker') assert(![...talk, ...ambient].some((line) => line.includes('{dog}')));
}

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export function resolve(s,c,n) { return n(s === "three" ? ' + JSON.stringify(three) + ' : s, c); }'));
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
globalThis.document = new EventTarget();
const { Group, Vector3 } = await import(three);
const { makeVisitors } = await import('../src/npc/visitors.js');
const focus = new Vector3();
const nav = { x: [-4, 40], z: [0, 0], start: [0, 1, 2], type: [0, 0], adj: [1, 0], width: [2, 2], nearest: () => 0, carriageway: () => false };
for (const kind of ['teens', 'tour', 'dog', 'stroller', 'family']) {
  const roll = Array.from({ length: 1000 }, (_, i) => (i + 0.5) / 1000).find((r) => walkingKind(12, false, () => r) === kind);
  assert.notEqual(roll, undefined);
  const original = Math.random;
  try {
    const visitors = makeVisitors({ nav, campus: { lawns: [] }, group: new Group(), paint: (m) => m, ground: 0 });
    let firstRoll = true;
    Math.random = () => {
      if (!firstRoll) return roll;
      firstRoll = false;
      return 0.9;
    };
    visitors.update(1.3, focus, 12, false, { add() {} }, false);
    const members = [];
    visitors.each((x, y, z, o) => { if (!o.dog) members.push(o); });
    assert.deepEqual(members.map((m) => m.role), walkingParty(kind, () => roll).map((m) => m.role));
    for (const m of members) {
      const target = visitors.targets(m).find((t) => t.key === 'v:' + m.id);
      assert(target, m.role);
      const lines = VISITOR_ROLES[m.role].talk;
      const seen = new Set();
      for (let i = 0; i < lines.length; i++) {
        target.act();
        const name = visitors.targets(m).find((t) => t.label.startsWith('Pet '))?.label.slice(4);
        assert(lines.some((line) => line.replace('{dog}', name) === m.bubble), m.bubble);
        seen.add(m.bubble);
      }
      assert.equal(seen.size, lines.length, m.role);
    }
  } finally {
    Math.random = original;
  }
}
for (const [roll, game] of [[0.25, 'tag'], [0.75, 'ball']]) {
  const original = Math.random;
  try {
    const seats = [{ x: 21, z: 0 }];
    const visitors = makeVisitors({ nav, campus: { lawns: [{ seats }] }, group: new Group(), paint: (m) => m, ground: 0 });
    let first = true;
    Math.random = () => { if (!first) return roll; first = false; return 0; };
    visitors.update(1.3, focus, 12, false, { add() {} }, false);
    const centre = new Vector3(21, 0, 0);
    visitors.update(0.01, centre, 12, false, { add() {} }, false);
    const kids = [];
    visitors.each((x, y, z, o) => { if (o.age === 'kid') kids.push(o); });
    assert(kids.length >= 2);
    for (const kid of kids) {
      assert.equal(kid.role, game);
      visitors.targets(kid).find((t) => t.key === 'v:' + kid.id).act();
      assert(VISITOR_ROLES[game].talk.includes(kid.bubble));
    }
  } finally {
    Math.random = original;
  }
}
console.log('Visitor parties, spawn conditions and role-specific conversations passed.');
