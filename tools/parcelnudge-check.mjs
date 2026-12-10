// The Parcels buttons' nudge (ui/parcels/unseen.js): a grant shows it, opening Parcels clears it, a reload keeps it clear
// (the seen mark lives in the save), a later grant shows it again, and a grant while Parcels is open never does.
// Also the merge rule (savemerge.js) keeps the higher mark and the key rides the notebook section.
// node tools/parcelnudge-check.mjs
import { ParcelNudge, SEEN_KEY } from '../src/ui/parcels/unseen.js';
import { mergeSection } from '../src/net/savemerge.js';
import { SECTION_OF, OWNED } from '../src/net/protocol.js';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; if (!ok || process.env.VERBOSE) console.log((ok ? 'ok   ' : 'FAIL ') + what); };

const bag = { next: 1, items: [] };
const save = {};
const grant = (id = 'tidewater.plain') => { bag.items.push({ k: 'box', id, u: bag.next, at: 1 }); bag.next++; };
const make = () => {
  const n = { shown: false };
  n.nudge = new ParcelNudge({ items: () => bag.items, next: () => bag.next, get: (k) => save[k], set: (k, v) => { save[k] = v; }, show: (on) => { n.shown = on; } });
  return n;
};

let a = make();
const seen = [];
a.nudge.watch((on) => seen.push(on));
a.nudge.refresh();
check(!a.shown, 'a new account with an empty bag has no nudge');
grant();
a.nudge.refresh();
check(a.shown, 'a grant shows the nudge');
bag.items.push({ k: 'catch', id: 'coho', u: bag.next++ });
check(a.shown, 'a non-parcel grant leaves it as it was');
a.nudge.open(true);
check(seen.length > 0 && seen.at(-1) === false && !a.nudge.on, 'the backpack dots follow the nudge');
check(!a.shown && save[SEEN_KEY] === bag.next - 1, 'opening Parcels clears it and saves the mark');
grant();
a.nudge.refresh();
check(!a.shown, 'a grant while Parcels is open does not show it');
a.nudge.open(false);
check(!a.shown, 'closing Parcels leaves it clear');

const b = make();
b.nudge.refresh();
check(!b.shown, 'after a reload it is still clear');
grant();
b.nudge.refresh();
check(b.shown, 'a new grant after the reload shows it again');
bag.items = bag.items.filter((e) => e.k !== 'box');
b.nudge.refresh();
check(!b.shown, 'selling or opening the new parcel clears it');

delete save[SEEN_KEY];
bag.items = [{ k: 'box', id: 'tidewater.plain', u: 3, at: 1 }];
const c = make();
c.nudge.refresh();
check(!c.shown, 'an account with parcels from before the mark starts clear');

check(SECTION_OF[SEEN_KEY] === 'notebook' && !OWNED.includes(SEEN_KEY), 'the mark is a client key in the notebook section');
check(mergeSection('notebook', { [SEEN_KEY]: 4 }, { [SEEN_KEY]: 9 }, { [SEEN_KEY]: 6 })[SEEN_KEY] === 9, 'a merge keeps the higher mark');
if (failed) process.exit(1);
console.log('parcelnudge-check: OK');
