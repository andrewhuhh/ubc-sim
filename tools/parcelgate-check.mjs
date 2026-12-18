// Proves the parcel level gate (economy/parcelgate.js, net/levelrule.js PARCEL_LEVEL): it starts locked, opens on the
// highest level a source reports and locks again when the server refuses, re-asks its sources at most every CHECK_MS, and
// the economy rules refuse boxbuy and open with 'level' while it is closed. Then reads the sources: every file that buys or
// opens a parcel (a boxbuy or open act, or the buyBox helpers) imports the gate, so a new entry point can't skip it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parcelGate } from '../src/economy/parcelgate.js';
import { PARCEL_LEVEL, parcelsOpen } from '../src/net/levelrule.js';
import { apply, fresh } from '../src/economy/actions.js';
import { ParcelNudge } from '../src/ui/parcels/unseen.js';

assert.equal(PARCEL_LEVEL, 1);
assert.equal(parcelGate.open, false, 'starts locked');
assert.equal(parcelGate.why(), 'Parcels unlock at Level 1');
const flips = [];
const off = parcelGate.on((o) => flips.push(o));
parcelGate.set('relay', 0);
parcelGate.set('progress', 0);
assert.equal(parcelGate.open, false);
parcelGate.set('progress', 1);
assert.equal(parcelGate.open, true);
assert.equal(parcelGate.why(), null);
parcelGate.set('relay', 3);
parcelGate.set('progress', 0);
assert.equal(parcelGate.open, true, 'one source is enough');
parcelGate.refused();
assert.equal(parcelGate.open, false, 'a server refusal locks it');
parcelGate.set('relay', 2);
assert.equal(parcelGate.open, true, 'and a source reporting a level opens it at once');
assert.deepEqual(flips, [true, false, true]);
off();

parcelGate.reset();
let asks = 0;
const unask = parcelGate.asker(async () => {
  asks++;
  if (asks === 2) parcelGate.set('progress', 1);
});
assert.equal(await parcelGate.check(1000), false);
assert.equal(await parcelGate.check(2000), false, 'throttled');
assert.equal(asks, 1);
assert.equal(await parcelGate.check(1000 + 9000), true, 'asks again after CHECK_MS and opens on a new level');
assert.equal(await parcelGate.check(1000 + 9000), true);
assert.equal(asks, 2, 'open asks nothing');
unask();
parcelGate.reset();
assert.equal(parcelGate.open, false);

assert.equal(parcelsOpen(0), false);
assert.equal(parcelsOpen(1), true);
const s = fresh();
s.wallet.cents = 100000;
for (const a of [{ t: 'boxbuy', shop: 'phone', id: 'tidewater' }, { t: 'boxbuy', shop: 'phone', id: 'tidewater', qty: 10 }, { t: 'open', u: 1 }]) {
  assert.deepEqual(apply(s, a, { now: 1, server: true, shop: true, parcels: false }), { ok: false, err: 'level' }, a.t);
}
assert.equal(s.wallet.cents, 100000);
assert.equal(s.backpack.items.length, 0);

let unlocked = false, mark;
const nudge = new ParcelNudge({ items: () => [{ k: 'box', id: 'tidewater', u: 4, at: 1 }], next: () => 5, get: () => mark, set: (k, v) => { mark = v; }, show() {}, unlocked: () => unlocked });
mark = 3;
nudge.refresh();
assert.equal(nudge.on, false, 'no nudge while locked');
nudge.open(true);
assert.equal(mark, 3, 'and Parcels open while locked marks nothing seen');
nudge.open(false);
unlocked = true;
nudge.refresh();
assert.equal(nudge.on, true, 'the held parcel is nudged once it unlocks');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const ENTRY = /t: 'boxbuy'|t: 'open'|\bbuyBoxes?\(/;
const ALLOWED = new Set(['src/economy/actions.js', 'src/economy/inventory.js', 'src/economy/parcelgate.js']);
const missing = walk(path.join(ROOT, 'src')).map((f) => path.relative(ROOT, f)).filter((f) => !ALLOWED.has(f) && ENTRY.test(fs.readFileSync(path.join(ROOT, f), 'utf8')) && !/parcelgate\.js/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
assert.deepEqual(missing, [], 'a parcel entry point that does not read the gate: ' + missing.join(', '));
const econ = fs.readFileSync(path.join(ROOT, 'server/econ.js'), 'utf8');
assert.ok(/parcelsOpen\(/.test(econ) && /parcels\s*\}/.test(econ), 'the server passes the level check to apply');
console.log('parcelgate-check: OK');
