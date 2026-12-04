// The Fabled tier (activities/fishing/fableddata.js, fabled.js): who they are, where and when they can appear, how the
// server chains them after a Legendary on the Predator rig (economy/actions.js), the five-stage fight with heading and
// each signature move, the payout and trophy, the notebook staying blank until one is caught, and the telegraphs.
import assert from 'node:assert/strict';
import { FABLED, FABLED_ODDS } from '../src/activities/fishing/fableddata.js';
import { FAB, SIGNS, FABLED_FIGHT, fabledAt, fabledOf, newFabledFight, stepFabled, fabledPar, phaseOf, fabledNotice, VEILED } from '../src/activities/fishing/fabled.js';
import { LOOT, BY_ID, TIERS, TIER_COLORS, AMBUSH, pool, catchOf, parOf, gradeOf, seeded, newFight, stepFight, namedLoss } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { ROD } from '../src/activities/fishing/roddata.js';
import { apply, fresh, LINE } from '../src/economy/actions.js';
import { price, category, fabledBounty, CATEGORIES } from '../src/economy/prices.js';
import { SHOPS } from '../src/activities/shops/shopdata.js';
import { gameAt, tideAt, weatherAt } from '../src/core/gametime.js';
import { conditions } from '../src/activities/fishing/fishloot.js';
import { fabledEvent, catchEvent } from '../server/news.js';

const N = 200000, rand = seeded(11);
const set = (...t) => new Set(t);

// The tier and its creatures.
assert.equal(TIERS[5], 'Fabled');
assert.match(TIER_COLORS[5], /^#[0-9a-f]{6}$/i, 'Fabled has its own colour');
assert.equal(new Set(TIER_COLORS).size, TIER_COLORS.length, 'every tier colour is distinct');
assert.deepEqual(FABLED.map((f) => f.id).sort(), ['caddy', 'kraken', 'oldjaws']);
const oar = BY_ID.oarfish;
for (const f of FABLED) {
  assert.equal(f.tier, 5, f.id + ' is tier 5');
  assert.ok(f.release, f.id + ' is released');
  assert.equal(BY_ID[f.id], f, f.id + ' is in BY_ID');
  assert.ok(!LOOT.includes(f), f.id + ' never bites on its own');
  assert.ok(SIGNS[f.sign], f.id + ' has a signature stage');
  assert.ok(f.note && !/\u2014/.test(f.note), f.id + ' has a note');
  const k = f.cm[1] / oar.cm[1];
  assert.ok(k >= 3 && k <= 6, f.id + ' is 3 to 6 times the oarfish (' + k.toFixed(1) + 'x)');
}
for (const z of Object.values(ZONES)) for (const tags of [set('night', 'fog', 'rain', 'highTide', 'summer', 'dusk', 'perfect')]) assert.ok(pool(z, tags).every(([it]) => it.tier < 5), z.id + ' never pools a Fabled');

// Where and when.
const at = (id, ...tags) => fabledAt(ZONES[id], set(id, ...tags)).map((f) => f.id);
assert.deepEqual(at('tower', 'fog', 'day'), ['caddy']);
assert.deepEqual(at('tip', 'night', 'clear'), ['caddy']);
assert.deepEqual(at('tower', 'clear', 'day'), [], 'the Caddy wants fog or night');
assert.deepEqual(at('acadia', 'night', 'highTide'), ['kraken']);
assert.deepEqual(at('spanish', 'night', 'lowTide'), [], 'the Kraken wants night and high tide');
assert.deepEqual(at('acadia', 'day', 'highTide'), []);
assert.deepEqual(at('wreck', 'rain', 'day'), ['oldjaws']);
assert.deepEqual(at('southwest', 'summer', 'dusk', 'clear'), ['oldjaws']);
assert.deepEqual(at('wreck', 'summer', 'day', 'clear'), [], 'Old Jaws wants a storm or a summer dusk');
assert.deepEqual(at('fraser', 'night', 'fog', 'rain', 'highTide'), [], 'no Fabled up the Fraser');

// The roll: only after a Legendary, only on the Predator rig, 1% of the time; forced only for the dev hook.
const leg = BY_ID.ironjaw, epic = BY_ID.lingcod, fog = set('tower', 'fog', 'day');
const rate = (it, rod) => Array.from({ length: N }, () => fabledOf(ZONES.tower, fog, it, rod, rand)).filter(Boolean).length / N;
const p = rate(leg, ROD.predator);
assert.ok(Math.abs(p - FABLED_ODDS.p) < 0.0015, 'a Fabled takes about 1% of won Legendaries on the rig (' + (p * 100).toFixed(2) + '%)');
assert.equal(rate(leg, ROD.surf), 0, 'other rods never meet one');
assert.equal(rate(leg, null), 0, 'nor the starter rod');
assert.equal(rate(epic, ROD.predator), 0, 'never straight after an Epic');
assert.equal(fabledOf(ZONES.tower, fog, BY_ID.thunderbird, ROD.predator, () => 0), null, 'never after a treasure');
assert.equal(fabledOf(ZONES.tower, set('tower', 'clear', 'day'), leg, ROD.predator, () => 0), null, 'none where none can appear right now');
assert.equal(fabledOf(ZONES.tower, set('tower', 'clear', 'day'), leg, null, () => 0, true)?.id, 'caddy', 'the dev hook forces the spot\'s Fabled');
const roll = fabledOf(ZONES.tower, fog, leg, ROD.predator, () => 0.001);
assert.ok(roll.id === 'caddy' && roll.kg >= FAB.caddy.kg[0] && roll.kg <= FAB.caddy.kg[1]);

// The server's chain: Epic or lower, a Legendary ambush, then a Fabled ambush, each a server-checked landing.
let now = 0;
for (let t = Date.UTC(2026, 9, 1); !now; t += 900000) if (conditions(ZONES.tower, weatherAt(t).kind, t).has('night')) now = t;
const s = fresh();
s.wallet.owned = ['predator'];
s.fishbook.total = 99;
const meter = { sk: 0 }, ctx = (r = () => 0.001) => ({ now, meter, rand: r, server: true });
const EPIC_PAR = parOf(catchOf('lingcod', 10)) * 1000;
meter.line = { id: 'lingcod', kg: 10, zone: 'tower', tags: ['night'], at: now - 60000, b: { k: 'striker', at: 0, nib: [], win: 600 }, hk: now - EPIC_PAR, hr: 0, rod: 'predator', am: { id: 'ironjaw', kg: 30 } };
let r = apply(s, { t: 'land', won: true, q: { f: 1, s: 0, l: 0 } }, ctx());
assert.equal(r.ambush?.id, 'ironjaw', 'a Legendary takes the Epic');
assert.equal(r.ambush.am?.id, 'caddy', 'a Fabled is rolled for the ambushing Legendary at the spot right now');
assert.equal(r.ambush.hk, now + AMBUSH.beat);
const legLine = meter.line;
now += AMBUSH.beat + 200;
r = apply(s, { t: 'land', won: true, q: { f: 1, s: 0, l: 0 } }, ctx());
assert.equal(r.err, 'too_fast', 'the Legendary still has to be fought');
meter.line = legLine;
now += parOf(catchOf('ironjaw', 30)) * 1000;
r = apply(s, { t: 'land', won: true, q: { f: 1, s: 0, l: 0 } }, ctx());
assert.equal(r.ambush?.id, 'caddy', 'the Fabled takes the won Legendary');
assert.equal(r.ambush.hk, now + AMBUSH.beat, 'after the same beat as a Legendary ambush');
assert.equal(s.fishbook.species.ironjaw, undefined, 'the Legendary is gone with it');
assert.deepEqual(fabledEvent('acc', { t: 'land' }, legLine, r), { kind: 'fabled', account: 'acc', id: 'caddy', zone: 'tower', st: 'on' }, 'the hook is telegraphed');
const fabLine = meter.line;
now += AMBUSH.beat + fabledPar() * 1000 * 0.3;
r = apply(s, { t: 'land', won: true, q: { f: 1, s: 0, l: 0, u: 0 } }, ctx());
assert.equal(r.err, 'too_fast', 'a Fabled cannot be landed under its par');
assert.deepEqual(fabledEvent('acc', { t: 'land' }, fabLine, r).st, 'lost', 'a refused landing loses it');
meter.line = fabLine;
now += fabledPar() * 1000;
const cents = s.wallet.cents;
r = apply(s, { t: 'land', won: true, q: { f: 1, s: 0, l: 0, u: 0 } }, ctx());
assert.equal(r.ok, true);
assert.ok(r.g >= 1, 'a clean Fabled fight grades');
assert.equal(r.c, fabledBounty('caddy', r.g), 'its bounty is paid');
assert.equal(s.wallet.cents - cents, r.c);
assert.deepEqual([r.item.k, r.item.id], ['trophy', 'caddy'], 'its trophy mount goes in the backpack');
assert.ok(price(r.item) > 0 && CATEGORIES[category(r.item)], 'the trophy is priced');
assert.ok(SHOPS.some((x) => x.buys[category(r.item)]), 'someone buys trophies');
assert.ok(!s.backpack.items.some((x) => x.k === 'catch' && x.id === 'caddy'), 'the creature itself is released');
assert.equal(s.fishbook.species.caddy.n, 1, 'it goes in the notebook');
assert.equal(fabledEvent('acc', { t: 'land' }, fabLine, r).st, 'won');
assert.equal(catchEvent('acc', r.line), null, 'no ordinary catch line on top of the telegraph');
assert.equal(fabledEvent('acc', { t: 'cast' }, fabLine, { ok: true, line: {} }).st, 'lost', 'casting over a hooked Fabled loses it');
assert.equal(fabledEvent('acc', { t: 'land' }, { ...fabLine, hk: 0 }, { ok: true }), null);
const graded = (u) => gradeOf(catchOf('caddy', 1500), { hook: 0, win: 1, fight: 0.95, snaps: 0, slack: 0, miss: u, reel: fabledPar() * 1.3, par: fabledPar() });
assert.ok(graded(0) > graded(3), 'each missed unwind costs grade');

const noRig = fresh();
noRig.fishbook.total = 99;
const m2 = { sk: 0, line: { ...legLine, rod: undefined, hk: now - 1e6, am: undefined } };
assert.ok(apply(noRig, { t: 'land', won: true, q: { f: 1, s: 0, l: 0 } }, { now, meter: m2, rand: () => 0.001, server: true }).g !== undefined, 'without the rig a won Legendary is simply landed');
const m3 = { sk: 0, line: { id: 'lingcod', kg: 10, zone: 'tower', tags: [], at: now - 60000, b: { k: 'striker', at: 0, nib: [], win: 600 }, hk: now - EPIC_PAR, hr: 0, am: { id: 'ironjaw', kg: 30 } } };
assert.equal(apply(fresh(), { t: 'land', won: true, q: { f: 1 } }, { now, meter: m3, rand: () => 0.001, server: true }).ambush.am, undefined, 'without the rig no Fabled follows a Legendary ambush');
const dev = fresh();
dev.wallet.owned = ['predator'];
const casts = Array.from({ length: 40 }, () => apply(dev, { t: 'cast', zone: 'tower', rod: 'predator', fab: 1 }, { now, rand }).line).filter((l) => BY_ID[l.id].kind !== 'junk' && BY_ID[l.id].kind !== 'treasure');
assert.ok(casts.length && casts.every((l) => l.fx === 1 && l.am && BY_ID[l.am.id].tier === BY_ID[l.id].tier + (BY_ID[l.id].tier === 4 ? 1 : 4 - BY_ID[l.id].tier)), 'the ?fabled hook forces the chain where no server runs');
const srv = apply(dev, { t: 'cast', zone: 'tower', rod: 'predator', fab: 1 }, { now, rand, meter: { sk: 0 }, server: true });
assert.equal(srv.line.fx, undefined, 'the server ignores the hook');

// The fight: five stages with the signature third.
const fight = (id, r0 = seeded(3)) => newFabledFight(catchOf(id, FAB[id].kg[0]), r0);
const m = fight('caddy');
assert.equal(m.phases, 5);
assert.deepEqual([1, 2, 3, 4, 5].map((phase) => phaseOf({ ...m, phase })), ['Hooked', 'Sounding', 'Coils', 'Breach', 'Final pull']);
assert.equal(phaseOf({ ...fight('kraken'), phase: 3 }), 'Ink');
assert.equal(phaseOf({ ...fight('oldjaws'), phase: 3 }), 'Bite-through');

// Heading: sweeping against the pull fills the bar, pointing with it stalls it and strains the line.
const still = (o) => Object.assign(fight('caddy'), { runIn: 99, pullIn: 99, fish: 0.5, zone: 0.4, zv: 0, fv: 0, target: 0.5, next: 99, tension: 0.2, pull: 1, pullTo: 1 }, o);
const step = (o, sweep, t = 0.5) => {
  const x = still(o), p0 = x.prog, t0 = x.tension;
  for (let i = 0; i < t * 30; i++) stepFabled(x, 1 / 30, false, sweep, () => 0.5);
  return { gain: x.prog - p0, strain: x.tension - t0, x };
};
const against = step({ rod: -1 }, -1), withIt = step({ rod: 1 }, 1), straight = step({ rod: 0 }, 0, 0.1);
assert.ok(against.x.against && !against.x.wrong);
assert.ok(withIt.x.wrong, 'pointing with the pull is wrong');
assert.ok(against.gain > 0 && withIt.gain <= 0, 'the wrong way stalls progress');
assert.ok(withIt.strain > against.strain + 0.3, 'and raises tension');
assert.ok(straight.gain < against.gain / 0.1 * 0.5 * 0.1 + 1e-9, 'a straight rod fills slower than sweeping against');
const calm = step({ pull: 0, pullTo: 0, rod: 0 }, 0);
assert.ok(calm.gain > 0 && !calm.x.wrong, 'a calm line needs no sweep');

// Sounding: progress only in the middle tension band, slack loses ground.
const sound = (tension, hold) => {
  const x = still({ phase: 2, tension, pull: 0, pullTo: 0, prog: 0.5 });
  stepFabled(x, 0.1, hold, 0, () => 0.5);
  return x;
};
assert.ok(sound(0.5, true).prog > 0.5 && sound(0.5, true).band, 'tension in the band builds progress');
assert.ok(sound(0.1, false).prog < 0.5, 'slack loses ground');
assert.equal(sound(0.9, false).prog, 0.5, 'too tight builds nothing');
assert.ok(sound(0.5, true).tension > 0.5 && sound(0.5, false).tension < 0.5, 'holding tightens, letting go slackens');

// Coils: sweep the other way to unwind; a missed unwind costs progress and counts against the grade.
const coil = (sweep) => {
  const x = still({ phase: 3, pull: 0, pullTo: 0, evIn: 0.01, rod: sweep, prog: 0.5, tension: 0 }), ev = [];
  let r1 = 0;
  for (let i = 0; i < 90; i++) ev.push(...stepFabled(x, 1 / 30, false, x.coil ? sweep * -x.coil.dir : 0, () => (r1 = (r1 + 0.37) % 1)));
  return { x, ev };
};
const good = coil(1), bad = coil(-1);
assert.ok(good.ev.includes('coil') && good.ev.includes('unwind') && good.x.misses === 0, 'sweeping against the coil unwinds it');
assert.ok(bad.ev.includes('tangle') && bad.x.misses === 1, 'sweeping with it misses the unwind');

// Ink: the bar goes dark for 2 to 3 s and an arm can show the pull the wrong way.
const ink = still({ sign: 'ink', phase: 3, evIn: 0.01, pullIn: 99 });
const iev = [];
for (let i = 0; i < 3; i++) iev.push(...stepFabled(ink, 1 / 30, false, 0, () => 0.1));
assert.ok(iev.includes('ink') && ink.ink >= FABLED_FIGHT.ink.dark[0] - 0.1 && ink.ink <= FABLED_FIGHT.ink.dark[1]);
assert.ok(ink.fake && Math.sign(ink.show) === -Math.sign(ink.pull), 'a grabbing arm shows a fake pull');
let clear = 0;
for (let i = 0; i < 120 && !clear; i++) clear = stepFabled(ink, 1 / 30, false, 0, () => 0.9).includes('clear');
assert.ok(clear && ink.show === ink.pull, 'the ink clears');

// Bite-through: let go within the window or the line is cut.
const bite = (letGo) => {
  const x = still({ sign: 'bite', phase: 3, evIn: 0.01, pull: 0, pullTo: 0, tension: 0 }), ev = [];
  for (let i = 0; i < 60 && !x.result; i++) ev.push(...stepFabled(x, 1 / 30, !(letGo && x.thrash > 0 && x.thrash < FABLED_FIGHT.bite.win - 0.2), 0, () => 0.5));
  return { x, ev };
};
assert.ok(bite(true).ev.includes('slack') && !bite(true).x.result, 'giving slack survives a thrash');
assert.equal(bite(false).x.result, 'snap', 'holding through a thrash snaps the line');

// Breach: faster than a Legendary's.
const fabBreach = Array.from({ length: 200 }, () => { const x = still({ phase: 4, run: 0, runIn: 0.01 }); stepFabled(x, 1 / 30, false, 0, Math.random); let t = 0; while (x.run > 0) { stepFabled(x, 1 / 30, false, 0, Math.random); t += 1 / 30; } return x.runIn; });
assert.ok(Math.max(...fabBreach) <= FABLED_FIGHT.breach.every[1] && FABLED_FIGHT.breach.every[1] < 2.4 + 1.6 && FABLED_FIGHT.breach.run < 0.85, 'breaches come faster and shorter than a Legendary\'s');

// Final pull: nothing counts until stamina is under 30%.
const fin = (stamina) => step({ phase: 5, stamina, pull: 0, pullTo: 0, rod: 0 }, 0, 0.1).gain;
assert.equal(fin(0.6), 0, 'a fresh Fabled gives no ground in the final pull');
assert.ok(fin(0.2) > 0, 'a tired one does');
assert.ok(fabledPar() > parOf(catchOf('ironjaw', 30)) * 1.5, 'a Fabled takes far longer than a Legendary');

// A steady player lands every one of them; one who sweeps the wrong way never does.
const play = (id, sweepRight, seed) => {
  const r2 = seeded(seed), x = newFabledFight(catchOf(id, FAB[id].kg[0]), r2);
  for (let t = 0; t < 600 && !x.result; t += 1 / 30) {
    let hold = x.fish > x.zone + x.zoneH * 0.5 + x.zv * 0.3;
    if (x.run > 0 || x.thrash > 0) hold = false;
    if (x.phase === 2) hold = x.tension < 0.52;
    const sw = x.coil ? -x.coil.dir : Math.abs(x.pull) > 0.3 ? -Math.sign(x.pull) : 0;
    stepFabled(x, 1 / 30, hold, sweepRight ? sw : -sw, r2);
  }
  return x.result;
};
for (const id of Object.keys(FAB)) {
  const won = Array.from({ length: 60 }, (_, i) => play(id, true, i + 1)).filter((x) => x === 'won').length;
  assert.ok(won >= 40, id + ': a steady player lands most (' + won + '/60)');
  assert.equal(Array.from({ length: 20 }, (_, i) => play(id, false, i + 1)).filter((x) => x === 'won').length, 0, id + ': sweeping with the pull never lands one');
}

// Telegraph lines.
assert.deepEqual(fabledNotice('on', 'Ana', 'caddy', 'Tower Beach'), ['Ana', ' has something enormous on the line at Tower Beach']);
assert.equal(fabledNotice('won', 'Ana', 'kraken', 'Acadia Beach')[2].text, 'English Bay Kraken');
assert.equal(fabledNotice('lost', 'Ana', 'oldjaws', 'Wreck Beach')[0].color, TIER_COLORS[5]);
assert.equal(fabledNotice('on', 'Ana', 'lingcod', 'Tower Beach'), null);
const unseen = (m) => namedLoss({ species: {}, total: 0 }, m.fab, m.seen);
for (const f of FABLED) {
  const m = newFabledFight(catchOf(f.id, f.kg[0]), () => 0.5), veil = Object.values(VEILED).join(' ');
  m.phase = 3;
  assert.equal(phaseOf(m, unseen(m)), VEILED.sign, f.name + ' hides its signature stage before a breach');
  assert.equal(phaseOf(m, namedLoss({ species: { [f.id]: { n: 1 } }, total: 1 }, f.id, m.seen)), SIGNS[f.sign], f.name + ' names it once caught before');
  assert.ok(!Object.values(SIGNS).some((s) => veil.includes(s)) && !/coil|unwound|ink\b|bit/i.test(veil), 'no veiled alert names a move');
  Object.assign(m, { phase: 4, run: 0, runIn: 0.01 });
  for (let i = 0; i < 40 && !m.seen; i++) stepFabled(m, 0.05, false, 0, () => 0.5);
  assert.ok(m.seen, f.name + ' breaching marks the fight');
  m.phase = 3;
  assert.equal(phaseOf(m, unseen(m)), SIGNS[f.sign], f.name + ' names it after a breach');
}
assert.deepEqual(fabledNotice('lost', 'Ana', null, 'Wreck Beach'), ['Something enormous', ' got away from ', 'Ana', ' at Wreck Beach'], 'an unnamed loss');
assert.equal(fabledNotice('on', 'Ana', null, 'Wreck Beach'), null);
const empty = { species: {}, total: 0 }, caught = { species: { oldjaws: { n: 1 } }, total: 1 }, jaws = { id: 'oldjaws', zone: 'wreck', hk: 1 };
assert.equal(fabledEvent('acc', { t: 'land' }, jaws, { ok: true, sk: 0 }, empty).anon, 1, 'an unknown Fabled lost before a breach stays unnamed');
assert.equal(fabledEvent('acc', { t: 'land', seen: 1 }, jaws, { ok: true, sk: 0 }, empty).anon, undefined, 'a breached Fabled is named');
assert.equal(fabledEvent('acc', { t: 'cast' }, jaws, { ok: true, line: {} }, caught).anon, undefined, 'a Fabled caught before is named');
assert.equal(fabledEvent('acc', { t: 'cast', seen: 1 }, jaws, { ok: true, line: {} }, empty).anon, 1, 'only a lost landing reports a breach');

console.log('fabled-check: OK, ' + FABLED.length + ' Fabled, ' + (p * 100).toFixed(2) + '% after a Legendary on the rig, par ' + fabledPar().toFixed(1) + ' s');
