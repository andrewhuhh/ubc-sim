// Where every phone app lives (src/ui/phone/homeplan.js): each app the game registers (an { id, name } app object in
// ui/phone/ or main.js) has exactly one place (the dock, the home grid, a host's tabs, a parent, no tile or a screen),
// the plan's lists agree with each other, and the earned tiles follow the ledger (homeplan.js earnedBy, which ui/phone/unlocks.js applies).
// The behaviour on screen is tools/phonehome-test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plan = await import('../src/ui/phone/homeplan.js');
const { DOCK, HOME, HOSTS, PARENT, NO_TILE, EARNED, SCREENS, earnedBy } = plan;

const srcs = [...fs.readdirSync(path.join(ROOT, 'src/ui/phone')).filter((f) => f.endsWith('.js')).map((f) => 'src/ui/phone/' + f), 'src/main.js'];
const apps = new Set();
for (const f of srcs) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/\bid: '(\w+)',\s*name: '[^']*',\s*icon:/g)) apps.add(m[1]);
for (const id of Object.keys(HOSTS)) apps.add(id);
assert.ok(apps.size >= 20, 'found ' + apps.size + ' phone apps');

const tabs = Object.values(HOSTS).flatMap((h) => h.tabs);
const places = (id) => [DOCK.includes(id) && 'dock', HOME.includes(id) && 'home', tabs.includes(id) && 'tab', id in PARENT && 'parent', NO_TILE.includes(id) && 'no tile', SCREENS.includes(id) && 'screen'].filter(Boolean);
for (const id of apps) {
  const p = places(id);
  assert.equal(p.length, 1, id + ' must have exactly one place in homeplan.js, has ' + (p.join(', ') || 'none'));
}
for (const id of [...DOCK, ...HOME, ...tabs, ...Object.keys(PARENT), ...NO_TILE, ...SCREENS]) assert.ok(apps.has(id), 'homeplan.js names ' + id + ', which no app registers');
for (const [id, parent] of Object.entries(PARENT)) assert.ok(DOCK.includes(parent) || HOME.includes(parent), id + "'s parent " + parent + ' has no tile');
for (const id of EARNED) assert.ok(HOME.includes(id), 'earned ' + id + ' is on the home grid');
assert.equal(DOCK.length, 4);

const { fresh } = await import('../src/economy/actions.js');
const s = fresh();
assert.deepEqual(earnedBy(s), [], 'a fresh account earns nothing');
assert.deepEqual(earnedBy({ ...s, home: { ...s.home, unit: 'brock' } }), ['decor'], 'a residence earns Decor');
assert.deepEqual(earnedBy({ ...s, home: { ...s.home, unit: null, decor: [{ id: 'rug' }] } }), ['decor'], 'decor kept after the lease earns Decor');
assert.deepEqual(earnedBy({ ...s, wallet: { ...s.wallet, posters: 0 } }), ['posters'], 'buying or pinning a poster earns Posters');
console.log('phonehome-check: ' + apps.size + ' apps placed: ok');
