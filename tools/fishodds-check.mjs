import assert from 'node:assert/strict';
import { TIERS, TREASURE_ODDS, pool, tierWeights, roll, seeded } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';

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

if (process.argv.includes('--table')) {
  const pct = (p) => (p * 100).toFixed(2) + '%';
  console.log('\n| Spot | Cast | Treasure | Junk | ' + TIERS.join(' | ') + ' | Legendary per bite |');
  console.log('|---|---|---|---|' + TIERS.map(() => '---|').join('') + '---|');
  for (const [id, name, e] of rows) console.log('| ' + id + ' | ' + name + ' | ' + pct(e.treasure) + ' | ' + pct(e.junk) + ' | ' + e.tier.map(pct).join(' | ') + ' | ' + pct(e.share[4]) + ' |');
}
