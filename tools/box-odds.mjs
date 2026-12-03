// Box odds: simulates opening each box tier from a fresh account, with and without its pity (player/boxdata.js
// TIERS, economy/closet.js pityRates), and prints the opens and spend until the first Epic or better and the first
// Legendary (mean, 99th percentile and worst), and each box's average resale against what it costs. Seeded, so
// the output only changes with the rules. Not a check: run it after changing box prices, rates or pity.
// node tools/box-odds.mjs [trials]
import { BOXES, INTRO, PIECE, TIERS } from '../src/player/cosmeticdata.js';
import { rollBox } from '../src/economy/closet.js';
import { piecePrice } from '../src/economy/prices.js';

const TRIALS = Number(process.argv[2]) || 20000;
let seed = 0x9e3779b9;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const $ = (c) => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const spend = (box, n) => Math.min(n, INTRO) * box.intro + Math.max(0, n - INTRO) * box.price;

function run(box) {
  const epic = [], leg = [];
  for (let i = 0; i < TRIALS; i++) {
    const cl = box.pity ? { pity: {} } : null;
    let e = 0;
    for (let n = 1; ; n++) {
      const band = PIECE[rollBox(box, rand, cl).id].band;
      if (!e && band >= 3) e = n;
      if (band === 5) {
        leg.push(n);
        break;
      }
    }
    epic.push(e);
  }
  return { epic, leg };
}

/** Average resale of what an account's first INTRO opens of the box roll, and of one open once pity has settled. */
function resale(box) {
  let intro = 0, later = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const cl = { pity: {} };
    for (let k = 0; k < INTRO * 3; k++) {
      const got = rollBox(box, rand, cl), c = piecePrice(PIECE[got.id], got.w, got.c);
      if (k < INTRO) intro += c;
      else if (k >= INTRO * 2) later += c;
    }
  }
  const settled = { pity: {} };
  for (let k = 0; k < 200000; k++) {
    const got = rollBox(box, rand, settled);
    if (k >= 1000) later += piecePrice(PIECE[got.id], got.w, got.c);
  }
  return { intro: intro / N, open: later / (N * INTRO + 199000) };
}

const stats = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return { mean: s.reduce((a, b) => a + b, 0) / s.length, p99: s[Math.floor(s.length * 0.99)], worst: s[s.length - 1] };
};
const cell = (box, n) => n + ' (' + $(spend(box, n)) + ')';
const row = (box, what, st, cap) => '| ' + what + ' | ' + st.mean.toFixed(1) + ' (' + $(spend(box, Math.round(st.mean))) + ') | ' + cell(box, st.p99) + ' | ' + (cap ? cell(box, cap) + ', guaranteed' : 'unbounded (' + st.worst + ' seen)') + ' |';

console.log('Trials per row: ' + TRIALS + ', from a fresh account. Spend counts the first ' + INTRO + ' of a tier at its intro price.\n');
for (const t of TIERS) {
  const box = BOXES.find((b) => b.tier === t.key && b.theme === 'tidewater');
  console.log('### ' + t.name.trim() + ' · ' + $(box.price) + ', first ' + INTRO + ' at ' + $(box.intro) + (box.pity ? ' · Epic+ by open ' + box.pity.epic + ', Legendary soft from ' + box.pity.soft + ', certain at ' + box.pity.hard : ' · no pity'));
  if (t.rates[5]) {
    const before = run({ ...box, pity: null }), after = run(box);
    console.log('\n| | mean opens (spend) | 99th percentile | worst |\n|---|---|---|---|');
    console.log(row(box, 'Epic+, before', stats(before.epic)));
    console.log(row(box, 'Epic+, after', stats(after.epic), box.pity?.epic));
    console.log(row(box, 'Legendary, before', stats(before.leg)));
    console.log(row(box, 'Legendary, after', stats(after.leg), box.pity?.hard));
  } else console.log('\nRolls Rare at most, so no pity.');
  const r = resale(box), tb = resale(BOXES.find((b) => b.tier === t.key && b.theme === 'thunderbird'));
  console.log('\nResale, average theme / Thunderbird (the cleanest wear): the first ' + INTRO + ' opens ' + $(r.intro) + ' / ' + $(tb.intro) + ' against ' + $(INTRO * box.intro) + ' paid; one later open ' + $(r.open) + ' / ' + $(tb.open) + ' against ' + $(box.price) + '.\n');
}
