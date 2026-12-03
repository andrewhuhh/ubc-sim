// The specialty rods (activities/fishing/roddata.js) play as their trade-offs say, through the same rules the server
// runs (economy/actions.js): buying, what a cast, a hook, a miss and a landing do on each rod, and the fight changes.
import assert from 'node:assert/strict';
import { RODS, ROD } from '../src/activities/fishing/roddata.js';
import { SHOPS } from '../src/activities/shops/shopdata.js';
import { BY_ID, TEMPERS, SHINY_ODDS, AMBUSH, roll, seeded, bitePlan, ambushOf, newFight, stepFight, catchOf, parOf } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { apply, fresh, cleanState, shinyOdds, STREAK, LINE } from '../src/economy/actions.js';

const N = 40000, rand = seeded(7);
const PAR = Math.round(parOf(catchOf('lingcod', 10)) * 1000);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

assert.deepEqual(RODS.map((r) => r.shop).sort(), [...new Set(RODS.map((r) => r.shop))].sort(), 'each fish buyer sells one rod');
for (const r of RODS) assert.ok(SHOPS.some((s) => s.id === r.shop && s.buys.fish), r.id + ' is sold by a fish buyer');

// Buying.
const s = fresh(), now = Date.UTC(2026, 5, 1, 12);
s.wallet.cents = 100000;
assert.equal(apply(s, { t: 'rodbuy', shop: 'jetty', id: 'surf' }, { now }).err, 'bad_shop', 'a rod is sold only by its fish buyer');
assert.equal(apply(s, { t: 'rodbuy', shop: 'landsend', id: 'predator' }, { now: now }).ok, true);
assert.equal(apply(s, { t: 'rodbuy', shop: 'landsend', id: 'predator' }, { now }).err, 'owned', 'a rod is bought once');
assert.equal(s.wallet.cents, 100000 - ROD.predator.price);
s.wallet.cents = 0;
assert.equal(apply(s, { t: 'rodbuy', shop: 'fish', id: 'glass' }, { now }).err, 'funds');
assert.deepEqual(cleanState(s).wallet.owned, ['predator'], 'an owned rod survives a reload');

// A cast names its rod only while it's owned.
const caster = (owned, extra = {}) => {
  const e = fresh();
  e.wallet.owned = owned;
  e.fishbook.total = 999;
  const meter = { sk: 0, ...extra };
  return { e, meter, cast: (a, at = now) => apply(e, { t: 'cast', zone: 'tower', ...a }, { now: at, meter, rand, server: true }) };
};
assert.equal(caster([]).cast({ rod: 'surf', perfect: true }).line.rod, undefined, 'an unowned rod casts as the starter rod');
const surf = caster(['surf']).cast({ rod: 'surf', perfect: true, at: [0, 46], p: [0, 0] });
assert.equal(surf.line.rod, 'surf');

// Surf: a perfect cast reaches further, skips junk and rolls heavier; a miss winds in slowly.
const { meter: sm, cast: sc } = caster(['surf']);
sc({ rod: 'surf', perfect: false, d: 20 });
assert.ok(Math.abs(sm.wind - (20 / (LINE.reel * ROD.surf.cast.miss)) * 1000 * LINE.slack) < 1e-6, 'a missed surf cast winds in slowly');
sc({ rod: 'surf', perfect: true }, now + 60000);
assert.ok(Math.abs(sm.wind - (ROD.surf.cast.far / LINE.reel) * 1000 * LINE.slack) < 1e-6, 'a perfect surf cast flies ' + ROD.surf.cast.far + ' m');
const perfect = new Set(['tower', 'rock', 'sea', 'clear', 'day', 'perfect']);
const rolls = (opts) => Array.from({ length: N }, () => roll(ZONES.tower, perfect, rand, opts));
const plainP = rolls({}), surfP = rolls({ rod: ROD.surf });
assert.equal(surfP.filter((c) => c.item.kind === 'junk').length, 0, 'a perfect surf cast never hooks junk');
assert.ok(plainP.some((c) => c.item.kind === 'junk'));
assert.ok(mean(surfP.map((c) => c.size)) > mean(plainP.map((c) => c.size)) + 0.05, 'a perfect surf cast rolls heavier');

// Jig: shorter waits, a hook window about half as long, and a struck nibble breaks the streak.
const striker = BY_ID.lingcod, base = new Set(['day', 'clear']);
assert.equal(bitePlan(striker, base, rand).win, TEMPERS.striker.win * 1000);
assert.ok(Math.abs(bitePlan(striker, base, rand, false, ROD.jig).win - 348) <= 1, 'a striker gives a jig rod about 0.35 s');
const waits = (rod) => mean(Array.from({ length: N }, () => bitePlan(striker, base, rand, false, rod).at));
assert.ok(waits(ROD.jig) < waits(null) * 0.7, 'a jig rod waits for bites far less');
for (const [rod, nib, kept] of [[null, 1, 3], ['jig', 0, 3], ['jig', 1, 0], ['glass', 0, 0]]) {
  const c = caster(rod ? [rod] : [], { sk: 3 });
  c.cast(rod ? { rod } : {});
  assert.equal(apply(c.e, { t: 'miss', ...(nib ? { nib: 1 } : {}) }, { now, meter: c.meter }).sk, kept, (rod || 'starter') + (nib ? ' struck nibble' : ' missed bite') + ' leaves a streak of ' + kept);
  assert.equal(c.meter.line, undefined, 'a miss gives up the line');
}
const c0 = newFight(catchOf('lingcod', 10)), cf = newFight(catchOf('lingcod', 10), Math.random, { rod: ROD.jig, fast: true });
assert.ok(cf.prog > c0.prog && cf.stamina < c0.stamina, 'a fast jig hook starts the fight ahead');

// Redline: a narrower bar, and the red band fills the bar faster and burns stamina; near-snaps cost no grade.
const fightAt = (rod, tension) => {
  const m = newFight(catchOf('lingcod', 10), () => 0.5, { rod });
  Object.assign(m, { tension, runIn: 99, fish: 0.5, zone: 0.4, target: 0.5, next: 99, fv: 0 });
  const p = m.prog, st = m.stamina;
  stepFight(m, 0.1, false, () => 0.5);
  return { m, gain: m.prog - p, burn: st - m.stamina };
};
assert.ok(fightAt(ROD.redline, 0).m.zoneH < fightAt(null, 0).m.zoneH, 'a redline bar is narrower');
const red = fightAt(ROD.redline, 0.85), cold = fightAt(ROD.redline, 0.2);
assert.ok(red.m.red && !cold.m.red, 'tension of 70–95% is the red band');
assert.ok(red.gain > cold.gain * 1.4 && red.burn > cold.burn, 'the red band fills the bar faster and tires the fish');
const held = newFight(catchOf('lingcod', 10), () => 0.5, { rod: ROD.redline });
Object.assign(held, { tension: 0.8, runIn: 99 });
stepFight(held, 0.5, true, () => 0.5);
assert.equal(held.tension, 0.8, 'holding between runs keeps redline tension up');
const landed = (rod, snaps) => {
  const c = caster(rod ? [rod] : []);
  const line = c.cast(rod ? { rod } : {}, now - 60000).line;
  c.meter.line = { ...line, id: 'lingcod', kg: 10, hk: now - PAR, hr: 50, b: { ...line.b, win: 600 } };
  delete c.meter.line.am;
  return apply(c.e, { t: 'land', won: true, q: { f: 1, s: snaps, l: 0 } }, { now, meter: c.meter }).g;
};
assert.ok(landed(null, 3) < landed(null, 0), 'near-snaps cost grade on other rods');
assert.equal(landed('redline', 3), landed('redline', 0), 'near-snaps cost no grade on a redline rod');

// Predator: salt water only, and every cast flies half again as far.
assert.equal(caster(['predator']).cast({ rod: 'predator', zone: 'nitobe' }).err, 'salt', 'a predator rig cannot fish a pond');
const { meter: pm, cast: pc } = caster(['predator']);
assert.equal(pc({ rod: 'predator', perfect: true }).ok, true);
assert.ok(Math.abs(pm.wind - ((LINE.far * ROD.predator.reach) / LINE.reel) * 1000 * LINE.slack) < 1e-6, 'a perfect predator cast flies ' + LINE.far * ROD.predator.reach + ' m');
assert.ok(ROD.surf.cast.far > LINE.far * ROD.predator.reach, 'the surf rod still casts furthest');

// Predator: far more ambushes where a Legendary can bite, harder ambush fights, smaller small fish.
const night = new Set(['tip', 'rock', 'sea', 'clear', 'night']), prey = BY_ID.lingcod;
const amb = (p) => Array.from({ length: N }, () => ambushOf(ZONES.tip, night, prey, AMBUSH.after, rand, false, p)).filter(Boolean).length / N;
assert.ok(Math.abs(amb(ROD.predator.ambush.p) - ROD.predator.ambush.p) < 0.01 && amb() < 0.02, 'a predator rig is ambushed about ' + ROD.predator.ambush.p * 100 + '% of the time');
const ambFight = newFight(catchOf('sturgeon', 80), () => 0.5, { rod: ROD.predator, ambush: true }), calm = newFight(catchOf('sturgeon', 80), () => 0.5);
assert.ok(ambFight.tension > 0 && ambFight.runIn < calm.runIn, 'an ambushing Legendary starts tight and runs sooner');
const smallKg = (rod) => mean(Array.from({ length: N }, () => roll(ZONES.tower, new Set(['tower', 'rock', 'sea', 'clear', 'day']), rand, { rod })).filter((c) => c.item.tier <= 1 && c.item.kind === 'fish').map((c) => c.size));
assert.ok(smallKg(ROD.predator) < smallKg(null) - 0.03, 'commons and uncommons come in smaller on a predator rig');

// Glass: a longer streak with more luck and climbing shiny odds; a harsher fight.
assert.equal(shinyOdds(null, 5), SHINY_ODDS);
assert.equal(shinyOdds(ROD.glass, ROD.glass.streak.from - 1), SHINY_ODDS);
assert.ok(Math.abs(shinyOdds(ROD.glass, ROD.glass.streak.max) - 1 / 48) < 1e-12 && shinyOdds(ROD.glass, 99) === shinyOdds(ROD.glass, ROD.glass.streak.max), 'glass shiny odds top out at 1/48');
const g = caster(['glass'], { sk: 0 });
for (let i = 0; i < 12; i++) {
  const at = now + i * 120000, line = g.cast({ rod: 'glass' }, at - 60000).line;
  g.meter.line = { ...line, id: 'lingcod', kg: 10, hk: at - PAR, hr: 0, b: { ...line.b, win: 600 } };
  delete g.meter.line.am;
  apply(g.e, { t: 'land', won: true, q: { f: 1, s: 0, l: 0 } }, { now: at, meter: g.meter });
}
assert.equal(g.meter.sk, ROD.glass.streak.max, 'a glass streak runs to ' + ROD.glass.streak.max);
assert.ok(ROD.glass.streak.max * ROD.glass.streak.step > STREAK.max * STREAK.step * 2, 'a full glass streak pushes rare odds much further');
assert.ok(fightAt(ROD.glass, 0).m.zoneH < fightAt(null, 0).m.zoneH, 'a glass bar is narrower');

console.log('rods-check: OK, ' + RODS.length + ' rods');
