import assert from 'node:assert/strict';
import { TIERS, TREASURE_ODDS, SHINY_ODDS, LOOT, TEMPERS, AMBUSH, TRASH_AMBUSH, pool, tierWeights, roll, seeded, bitePlan, temperOf, ambushOf, ambushers } from '../src/activities/fishing/fishloot.js';
import { STREAK } from '../src/economy/actions.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { FRENZY, BREACH, frenzies, starting, frenzyAt, breaches, breachAt } from '../src/activities/fishing/frenzy.js';

const N = 200000;
const LEGENDARY = 0.006, POND_LEGENDARY = 0.009;
const legendaryOf = (z) => (z.fresh ? POND_LEGENDARY : LEGENDARY);
const CASES = [['base', []], ['perfect', ['perfect']], ['perfect night', ['perfect', 'night']]];
const tagsOf = (z, extra) => new Set([z.id, z.kind, z.fresh ? 'fresh' : 'sea', 'clear', extra.includes('night') ? 'night' : 'day', ...extra]);
const near = (got, p, n, what) => assert.ok(Math.abs(got / n - p) <= 4 * Math.sqrt((p * (1 - p)) / n) + 1e-9, what + ': ' + ((got / n) * 100).toFixed(3) + '% vs ' + (p * 100).toFixed(3) + '%');

const expected = (z, tags, real = tags) => {
  const bites = pool(z, tags).filter(([it]) => it.kind !== 'junk' && it.kind !== 'treasure');
  const tw = tierWeights(z, tags, real).map((w, t) => (bites.some(([it, iw]) => it.tier === t && iw > 0) ? w : 0));
  const sum = tw.reduce((a, b) => a + b, 0);
  const junk = z.junk * (tags.has('rain') ? 1.3 : 1) * (tags.has('perfect') ? 0.5 : 1);
  return { treasure: TREASURE_ODDS, junk: (1 - TREASURE_ODDS) * junk, share: tw.map((w) => w / sum), tier: tw.map((w) => (1 - TREASURE_ODDS) * (1 - junk) * (w / sum)) };
};

const tally = (z, tags, rand, opts) => {
  const got = { treasure: 0, junk: 0, tier: [0, 0, 0, 0, 0], ids: {} };
  for (let i = 0; i < N; i++) {
    const it = roll(z, tags, rand, opts).item;
    got.ids[it.id] = (got.ids[it.id] || 0) + 1;
    if (it.kind === 'treasure') got.treasure++;
    else if (it.kind === 'junk') got.junk++;
    else got.tier[it.tier]++;
  }
  return got;
};

const rows = [];
let seed = 1;
for (const z of Object.values(ZONES)) {
  assert.ok(Math.abs(z.tiers[4] - legendaryOf(z) * 100) < 1e-9, z.id + ' legendary weight');
  assert.ok(Math.abs(z.tiers.reduce((a, b) => a + b, 0) - 100) < 1e-9, z.id + ' tiers sum to 100');
  const leg = [];
  for (const [name, extra] of CASES) {
    const tags = tagsOf(z, extra), e = expected(z, tags), rand = seeded(seed++);
    const got = { treasure: 0, junk: 0, tier: [0, 0, 0, 0, 0] };
    for (let i = 0; i < N; i++) {
      const it = roll(z, tags, rand).item;
      if (it.kind === 'treasure') got.treasure++;
      else if (it.kind === 'junk') got.junk++;
      else got.tier[it.tier]++;
    }
    const bites = N - got.treasure - got.junk;
    near(got.treasure, TREASURE_ODDS, N, z.id + ' ' + name + ' treasure per cast');
    near(got.junk, e.junk, N, z.id + ' ' + name + ' junk per cast');
    got.tier.forEach((n, t) => near(n, e.share[t], bites, z.id + ' ' + name + ' ' + TIERS[t] + ' share of bites'));
    if (name === 'base') near(got.tier[4], legendaryOf(z), bites, z.id + ' legendary at ' + legendaryOf(z) * 100 + '% of bites');
    leg.push(got.tier[4] / bites);
    rows.push([z.id, name, e]);
  }
  assert.ok(leg[0] < leg[1] && leg[1] < leg[2], z.id + ' perfect cast and night raise legendary odds');

  assert.ok(z.hidden?.length, z.id + ' has a hidden window');
  for (const [when] of z.hidden) {
    const extra = [...when, ...(when.some((t) => t === 'dawn' || t === 'dusk') ? ['twilight'] : [])];
    const tags = tagsOf(z, extra), wx = when.find((t) => ['rain', 'fog', 'snow'].includes(t));
    if (wx) tags.delete('clear');
    const e = expected(z, tags), plain = expected(z, tags, new Set()), got = tally(z, tags, seeded(seed++));
    const bites = N - got.treasure - got.junk;
    near(got.treasure, TREASURE_ODDS, N, z.id + ' ' + when + ' treasure per cast');
    got.tier.forEach((n, t) => near(n, e.share[t], bites, z.id + ' ' + when + ' ' + TIERS[t] + ' share of bites'));
    assert.ok(e.share[4] > plain.share[4] && e.share[3] > plain.share[3], z.id + ' ' + when + ' raises epic and legendary');
    const clock = tally(z, tags, seeded(seed++), { real: tagsOf(z, []) });
    near(clock.tier[4], plain.share[4], N - clock.treasure - clock.junk, z.id + ' ' + when + ' gives nothing when the real clock is outside it');
    if (when.length > 1) for (const t of when) {
      const part = tagsOf(z, [t]);
      assert.deepEqual(tierWeights(z, part), tierWeights(z, part, new Set()), z.id + ' half of ' + when + ' (' + t + ') gives nothing');
    }
    rows.push([z.id, 'hidden ' + when.join('+'), e]);
  }
  console.log('ok  ' + z.id);
}

// Frenzies: a week of the schedule, then 200k casts into one of each tier.
const HOUR = 3600000, week = Date.UTC(2026, 0, 5), seen = new Map();
for (let h = 0; h < 168; h++) {
  const hour = new Map();
  for (let t = week + h * HOUR; t < week + (h + 1) * HOUR; t += 30000) {
    const live = frenzies(t);
    assert.ok(live.length <= FRENZY.live, 'at most ' + FRENZY.live + ' frenzies at once');
    assert.equal(new Set(live.map((f) => f.x + ',' + f.z)).size, live.length, 'live frenzies sit on different points');
    for (const f of live) hour.set(f.id, f);
  }
  assert.ok(hour.size >= FRENZY.count[0] && hour.size <= FRENZY.count[1], hour.size + ' frenzies in hour ' + h);
  assert.deepEqual(starting(week + h * HOUR - 1, week + (h + 1) * HOUR - 1).map((f) => f.id), [...hour.values()].sort((a, b) => a.start - b.start).map((f) => f.id), 'starting lists hour ' + h);
  for (const f of hour.values()) seen.set(f.id, f);
}
assert.ok(seen.size >= 2.7 * 168 && seen.size <= 3.3 * 168, 'about three frenzies an hour: ' + seen.size + ' a week');
const byTier = [0, 0, 0, 0, 0];
for (const f of seen.values()) {
  const min = (f.end - f.start) / 60000;
  assert.ok(f.tier >= 1 && f.tier <= 3 && f.item.tier === f.tier, f.id + ' is Uncommon to Epic');
  assert.ok(min >= FRENZY.min[f.tier] && min <= FRENZY.max[f.tier] && min >= 2 && min <= 15, f.id + ' lasts ' + min.toFixed(1) + ' min');
  assert.ok(!ZONES[f.zone].fresh && (!f.item.where || f.item.where.includes(f.zone)), f.id + ' fish lives at ' + f.zone);
  const mid = (f.start + f.end) / 2;
  assert.equal(frenzyAt(mid, f.x + f.r * 0.9, f.z)?.id, f.id, f.id + ' takes a cast inside its radius');
  assert.equal(frenzyAt(mid, f.x + f.r + 1, f.z), null, f.id + ' ignores a cast outside its radius');
  assert.equal(frenzyAt(f.end, f.x, f.z), null, f.id + ' is over at its end');
  byTier[f.tier]++;
}
assert.ok(byTier[1] > byTier[2] && byTier[2] > byTier[3] && byTier[3] > 0, 'rarer frenzies are rarer: ' + byTier.slice(1, 4));
for (const t of [1, 2, 3]) {
  const f = [...seen.values()].find((x) => x.tier === t && x.item.shiny), z = ZONES[f.zone];
  const tags = tagsOf(z, ['perfect']), rand = seeded(seed++);
  let same = 0, shiny = 0;
  for (let i = 0; i < N; i++) {
    const c = roll(z, tags, rand, { force: f.item });
    if (c.item === f.item) same++;
    if (c.shiny) shiny++;
  }
  assert.equal(same, N, TIERS[t] + ' frenzy always gives ' + f.item.id);
  near(shiny, SHINY_ODDS, N, TIERS[t] + ' frenzy shiny odds');
}
console.log('ok  frenzies: ' + seen.size + ' a week (' + byTier.slice(1, 4).join(' / ') + ' Uncommon / Rare / Epic)');

// Breaches: the window and radius, then 200k casts on one of each tier.
const found = breaches(-480, -1830, 3000, week, week + 6 * HOUR), first = [0, 1, 2, 3, 4].map((t) => found.find((b) => b.tier === t));
for (const b of first.filter(Boolean)) {
  assert.equal(breachAt(b.t + 5000, b.x + BREACH.r * 0.8, b.z)?.id, b.id, b.id + ' takes a cast within 10 s');
  assert.notEqual(breachAt(b.t + BREACH.window + 1000, b.x, b.z)?.id, b.id, b.id + ' is stale after 10 s');
  assert.notEqual(breachAt(b.t - 1000, b.x, b.z)?.id, b.id, b.id + ' does not count before it happens');
  assert.notEqual(breachAt(b.t + 2000, b.x + BREACH.r + 1, b.z)?.id, b.id, b.id + ' ignores a cast outside its radius');
  const z = ZONES[b.zone], tags = tagsOf(z, []), p = BREACH.boost[b.tier];
  const base = tally(z, tags, seeded(seed++)).ids[b.item.id] || 0, boosted = tally(z, tags, seeded(seed++), { boost: { item: b.item, p } }).ids[b.item.id] || 0;
  near(boosted, p + (1 - p) * (base / N), N, b.zone + ' ' + TIERS[b.tier] + ' breach (' + b.item.id + ') adds ' + p * 100 + '%');
}
assert.ok(first[0] && first[1] && first[2], 'breaches of Common to Rare fish in six hours');
assert.deepEqual(BREACH.boost.map((p) => p >= 0.05 && p <= 0.3), [true, true, true, true, true], 'breach boosts are 5% to 30%');
console.log('ok  breaches: ' + found.length + ' near Acadia in six hours');

// Bites: each temperament's wait, its nibbles and its window, then the common mix against the old flat 2.5–9 s.
const plain = new Set(['day', 'clear']), waitsOf = (it, tags, n = 40000, rand = seeded(seed++)) => Array.from({ length: n }, () => bitePlan(it, tags, rand));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
for (const [k, T] of Object.entries(TEMPERS)) {
  const it = LOOT.find((x) => temperOf(x) === k), plans = waitsOf(it, plain), w = plans.map((b) => b.at / 1000).sort((a, b) => a - b);
  assert.ok(w[0] >= T.clamp[0] - 1e-3 && w.at(-1) <= T.clamp[1] + 1e-3, k + ' waits stay within ' + T.clamp);
  assert.ok(Math.abs(w[w.length >> 1] - T.wait[0]) < 0.15, k + ' median wait ' + w[w.length >> 1].toFixed(2) + ' s');
  assert.ok(plans.every((b) => b.win === T.win * 1000 && b.k === k), k + ' window');
  assert.ok(plans.every((b) => b.nib.length <= T.nib[1] && b.nib.every((t, i) => t >= 600 && t <= b.at - 799 && (!i || t - b.nib[i - 1] >= 400))), k + ' nibbles come at least 0.8 s before the bite and apart');
  console.log('ok  ' + k + ': median ' + w[w.length >> 1].toFixed(1) + ' s, mean ' + mean(w).toFixed(1) + ' s, 95th ' + w[Math.floor(w.length * 0.95)].toFixed(1) + ' s, ' + mean(plans.map((b) => b.nib.length)).toFixed(1) + ' nibbles');
}
const commons = LOOT.filter((it) => it.tier === 0 && it.kind !== 'junk'), cw = mean(commons.flatMap((it) => waitsOf(it, plain, 4000).map((b) => b.at / 1000)));
assert.ok(cw > 4.5 && cw < 6.5, 'commons wait about as long as the old flat 2.5–9 s (5.75 s): ' + cw.toFixed(2) + ' s');
const slow = waitsOf(LOOT.find((x) => temperOf(x) === 'cautious'), plain).filter((b) => b.at > 20000).length / 40000;
assert.ok(slow > 0.02 && slow < 0.12, 'a cautious fish sometimes takes over 20 s: ' + (slow * 100).toFixed(1) + '%');
const herring = LOOT.find((x) => x.id === 'herring'), base = mean(waitsOf(herring, plain).map((b) => b.at));
for (const [tag, k] of [['rain', 0.85], ['twilight', 0.8], ['perfect', 0.6]]) {
  const got = mean(waitsOf(herring, new Set([...plain, tag])).map((b) => b.at)) / base;
  assert.ok(Math.abs(got - k) < 0.03, tag + ' shortens the wait ×' + k + ': ×' + got.toFixed(3));
}
assert.ok(waitsOf(herring, plain, 2000).every((b) => b.at > 0) && Array.from({ length: 2000 }, () => bitePlan(herring, plain, Math.random, true)).every((b) => b.at >= 400 && b.at <= 1600 && !b.nib.length), 'frenzy fish bite within 0.4–1.6 s');
console.log('ok  bites: commons wait ' + cw.toFixed(2) + ' s on average, ' + (slow * 100).toFixed(1) + '% of cautious bites take over 20 s');

// Streaks: the luck at a full streak, and the share of Rare and rarer bites it gives.
const tw = (z, luck) => tierWeights(z, tagsOf(z, []), undefined, luck), luckMax = STREAK.max * STREAK.step;
assert.ok(Math.abs(luckMax - 0.25) < 1e-9, 'a full streak is +25% on Rare and rarer weights');
for (const z of Object.values(ZONES)) {
  const share = (w) => (w[2] + w[3] + w[4]) / w.reduce((a, b) => a + b, 0), a = share(tw(z, 0)), b = share(tw(z, luckMax));
  assert.ok(b > a && b / a < 1.25 + 1e-9, z.id + ' a full streak raises Rare-and-up bites by at most 25%: ×' + (b / a).toFixed(3));
}
console.log('ok  streak: Rare-and-up bites ×' + Math.max(...Object.values(ZONES).map((z) => { const w0 = tw(z, 0), w1 = tw(z, luckMax); return ((w1[2] + w1[3] + w1[4]) / w1.reduce((a, b) => a + b, 0)) / ((w0[2] + w0[3] + w0[4]) / w0.reduce((a, b) => a + b, 0)); })).toFixed(3) + ' at most on a full streak');

// Ambush: about 1% of won Epic-or-lower fights at every spot, from the Legendaries that can bite there now, never on a
// Legendary, in a player's first catches or where no Legendary can bite.
assert.ok(AMBUSH.p >= 0.005 && AMBUSH.p <= 0.02 && AMBUSH.after >= 5, 'an ambush is rare and waits for the first catches');
for (const z of Object.values(ZONES)) for (const [name, extra] of [['day', []], ['night', ['night']], ['night rain', ['night', 'rain']]]) {
  const tags = tagsOf(z, extra), list = ambushers(z, tags), rand = seeded(seed++), ids = new Set(list.map(([it]) => it.id));
  assert.ok(list.length && list.every(([it]) => it.tier === 4 && (!it.where || it.where.includes(z.id)) && (!it.req || it.req.every((t) => tags.has(t)))), z.id + ' ' + name + ' ambushers live there');
  for (const t of [0, 1, 2, 3]) {
    const it = pool(z, tags).find(([x, w]) => x.tier === t && x.kind !== 'junk' && x.kind !== 'treasure' && w > 0)?.[0];
    if (!it) continue;
    let n = 0;
    for (let i = 0; i < N / 4; i++) {
      const am = ambushOf(z, tags, it, AMBUSH.after, rand);
      if (!am) continue;
      assert.ok(ids.has(am.id), z.id + ' ambusher ' + am.id + ' lives there');
      n++;
    }
    near(n, AMBUSH.p, N / 4, z.id + ' ' + name + ' ' + TIERS[t] + ' ambush odds');
  }
  const leg = list[0][0];
  assert.ok(Array.from({ length: 5000 }, () => ambushOf(z, tags, leg, 999, rand)).every((x) => x === null), z.id + ' never ambushes a Legendary');
}
{
  const z = ZONES.tower, tags = tagsOf(z, []), it = LOOT.find((x) => x.id === 'herring'), rand = seeded(seed++);
  assert.ok(Array.from({ length: 20000 }, () => ambushOf(z, tags, it, AMBUSH.after - 1, rand)).every((x) => x === null), 'no ambush in the first catches');
  const lone = { ...ZONES.garden, id: 'nowhere' }, carp = LOOT.find((x) => x.id === 'pumpkinseed');
  assert.equal(ambushers(lone, tagsOf(lone, [])).length, 0, 'a spot with no Legendary has no ambushers');
  assert.equal(ambushOf(lone, tagsOf(lone, []), carp, 999, rand, true), null, 'no ambush where no Legendary can bite, even forced');
  for (const x of LOOT.filter((x) => x.kind === 'treasure')) assert.equal(ambushOf(z, tags, x, 999, rand, true), null, 'treasure is never ambushed: ' + x.id);
  const bin = LOOT.find((x) => x.trash);
  for (const x of LOOT.filter((x) => x.kind === 'junk')) {
    assert.equal(ambushOf(z, tags, x, AMBUSH.after - 1, rand), null, 'no trash ambush in the first catches: ' + x.id);
    assert.equal(ambushOf(z, tags, x, 999, rand, true).id, bin.id, 'trash is ambushed by the Bin Eel: ' + x.id);
  }
  assert.ok(Object.values(ZONES).every((zz) => pool(zz, tagsOf(zz, ['night', 'rain'])).every(([x]) => !x.trash) && ambushers(zz, tagsOf(zz, ['night'])).every(([x]) => !x.trash)), 'the Bin Eel is in no pool and no Legendary ambush');
  near(Array.from({ length: 200000 }, () => ambushOf(z, tags, LOOT.find((x) => x.id === 'can'), 999, rand)).filter(Boolean).length, TRASH_AMBUSH.p, 200000, 'trash ambush rate');
  const night = tagsOf(ZONES.tip, ['night']), seen = {}, list = ambushers(ZONES.tip, night), sum = list.reduce((s, [, w]) => s + w, 0);
  for (let i = 0; i < N; i++) { const am = ambushOf(ZONES.tip, night, it, 999, rand, true); seen[am.id] = (seen[am.id] || 0) + 1; }
  for (const [x, w] of list) near(seen[x.id] || 0, w / sum, N, 'tip night ambusher ' + x.id + ' by its weight');
}
console.log('ok  ambush: ' + (AMBUSH.p * 100).toFixed(1) + '% of won Epic-or-lower fights after ' + AMBUSH.after + ' catches');

if (process.argv.includes('--table')) {
  const pct = (p) => (p * 100).toFixed(2) + '%';
  console.log('\n| Spot | Cast | Treasure | Junk | ' + TIERS.join(' | ') + ' | Legendary per bite |');
  console.log('|---|---|---|---|' + TIERS.map(() => '---|').join('') + '---|');
  for (const [id, name, e] of rows) console.log('| ' + id + ' | ' + name + ' | ' + pct(e.treasure) + ' | ' + pct(e.junk) + ' | ' + e.tier.map(pct).join(' | ') + ' | ' + pct(e.share[4]) + ' |');
}
