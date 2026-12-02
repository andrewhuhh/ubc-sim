import assert from 'node:assert/strict';
import { TIERS, TREASURE_ODDS, SHINY_ODDS, pool, tierWeights, roll, seeded } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { FRENZY, BREACH, frenzies, starting, frenzyAt, breaches, breachAt } from '../src/activities/fishing/frenzy.js';

const N = 200000;
const LEGENDARY = 0.006;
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
  assert.equal(z.tiers[4], LEGENDARY * 100, z.id + ' legendary weight');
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
    if (name === 'base') near(got.tier[4], LEGENDARY, bites, z.id + ' legendary at 0.6% of bites');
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

if (process.argv.includes('--table')) {
  const pct = (p) => (p * 100).toFixed(2) + '%';
  console.log('\n| Spot | Cast | Treasure | Junk | ' + TIERS.join(' | ') + ' | Legendary per bite |');
  console.log('|---|---|---|---|' + TIERS.map(() => '---|').join('') + '---|');
  for (const [id, name, e] of rows) console.log('| ' + id + ' | ' + name + ' | ' + pct(e.treasure) + ' | ' + pct(e.junk) + ' | ' + e.tier.map(pct).join(' | ') + ' | ' + pct(e.share[4]) + ' |');
}
