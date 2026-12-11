// What each rod is good and bad at, for the rod card (rodcard.js): its statline, the few stats it raises or that define
// it, and short pros and cons, all worked out from its roddata.js fields so a new rod's card follows its numbers. Each
// row shows its number against the starter rod; a stat two or more rods raise is also scored 1 to 5 on one scale across
// them (the starter's level 1, the best rod's 5), which puts a rod's strongest stats first.
import { AMBUSH, TREASURE_ODDS, SHINY_ODDS, SIZE_ROLL, rangeOf } from './fishloot.js';
import { FABLED_ODDS } from './fableddata.js';
import { ZONES } from './fishzones.js';
import { lineOf } from './fabled.js';
import { RODS, paceOf } from './roddata.js';
import { DEPTH } from './depth.js';
import { LINE, STREAK } from '../../economy/actions.js';
import { sizePay } from '../../economy/prices.js';

const pct = (m) => Math.round(Math.abs(1 - m) * 100) + '%';
const times = (m) => (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10).toString().replace(/\.0$/, '') + '×';
const MAX_STATS = 3;

/** The mean of f(u) for u uniform on [0, 1]. */
const mean = (f, n = 200) => {
  let s = 0;
  for (let i = 0; i < n; i++) s += f((i + 0.5) / n);
  return s / n;
};

/** A landed fish's size roll on `rod` (fishloot.js roll): [exponent, cap]. A cast rod's `size` holds on a perfect cast. */
const sizeRoll = (rod) => (rod?.deep ? [rod.deep.size, rod.deep.over] : [rod?.cast?.size ?? SIZE_ROLL, 1]);
const sizeOf = (rod) => { const [e, over] = sizeRoll(rod); return over / (e + 1); };
const payOf = (rod) => { const [e, over] = sizeRoll(rod); return mean((u) => sizePay(over * u ** e)); };

/**
 * The share of bites on `rod` that bring a Legendary, bitten (`legend`, offshore `deep.tiers`) or ambushing a Common or
 * Uncommon, over the spots `where` can fish.
 */
function legendsOf(rod, where = rod) {
  const zones = Object.values(ZONES).filter((z) => !(z.fresh && (where?.salt || where?.deep)));
  const p = rod?.ambush?.p ?? AMBUSH.p, share = 1 - (rod?.ambush?.epic ?? AMBUSH.epic), k = rod?.legend ?? 1, m = rod?.deep?.tiers;
  return zones.reduce((s, { tiers }) => {
    const t = tiers.map((w, i) => w * (m?.[i] ?? 1) * (i === 4 ? k : 1)), all = t.reduce((a, b) => a + b, 0);
    return s + (t[4] + (t[0] + t[1]) * p * share) / all;
  }, 0) / zones.length;
}
const gain = (m, v = times(m)) => ({ r: m, v });
/** How far out a rod's perfect cast counts for its range (fishloot.js RANGE; economy/actions.js cast): reach past 1 doesn't. */
const rangeFar = (rod) => (rod?.cast?.far ?? LINE.far) * Math.min(1, rod?.reach ?? 1);

/**
 * Every stat a rod can raise, most defining first: `of` gives its gain over the starter rod (`r`, above 1 to show, or
 * true for one with no measure) and the number the card shows (`v`).
 */
const STATS = [
  { k: 'treasure', label: 'Treasure', of: (rod) => rod?.scrap && gain(rod.scrap.treasure / TREASURE_ODDS) },
  { k: 'pairs', label: 'Pairs', of: (rod) => rod?.twin && { r: true, v: Math.round(rod.twin.p * 100) + '%' } },
  { k: 'size', label: 'Fish size', of: (rod) => gain(sizeOf(rod) / sizeOf(null)) },
  { k: 'value', label: 'Value per fish', of: (rod) => { const m = payOf(rod) / payOf(null); return gain(m, '+' + pct(m)); } },
  { k: 'legend', label: 'Legendaries', of: (rod) => gain(legendsOf(rod) / legendsOf(null, rod)) },
  { k: 'ambush', label: 'Ambushes', of: (rod) => rod?.ambush && gain(rod.ambush.p / AMBUSH.p) },
  { k: 'line', label: 'Line strength', of: (rod) => gain(lineOf(rod)) },
  { k: 'shiny', label: 'Shiny odds', of: (rod) => gain((rod?.streak?.base ?? SHINY_ODDS) / SHINY_ODDS) },
  { k: 'streak', label: 'Streak shinies', of: (rod) => rod?.streak?.shiny && gain(rod.streak.shiny / SHINY_ODDS) },
  { k: 'legendShiny', label: 'Shiny Legendaries', of: (rod) => { const S = rod?.streak, top = S?.peak?.at(-1) ?? S?.legend; return top && gain(top / SHINY_ODDS); } },
  { k: 'luck', label: 'Streak luck', of: (rod) => { const S = rod?.streak; return gain(S ? (S.step * S.max) / (STREAK.step * STREAK.max) : 1); } },
  { k: 'bite', label: 'Bite speed', of: (rod) => gain(1 / (rod?.bite?.wait ?? 1)) },
  { k: 'fight', label: 'Fight speed', of: (rod) => { const F = rod?.fight; return gain(((F?.red ? F.gain : 1) * paceOf(rod, 2)) / (1 - (rod?.fast?.prog ?? 0))); } },
  { k: 'range', label: 'Range', of: (rod) => { const d = (rod?.cast?.far ?? LINE.far) * (rod?.reach ?? 1); return gain(d / LINE.far, Math.round(d) + ' m'); } },
  { k: 'window', label: 'Hook window', of: (rod) => gain(rod?.bite?.win ?? 1) },
];
const STAT = Object.fromEntries(STATS.map((st) => [st.k, st]));

const raised = (s) => !!s && (s.r === true || s.r > 1.005);

/** Each stat's scale: the best gain among the rods that raise it, or null where fewer than two do. */
const scales = () => Object.fromEntries(STATS.map((st) => {
  const rs = RODS.map((r) => st.of(r)).filter(raised).map((s) => s.r);
  return [st.k, rs.length > 1 && rs.every((r) => r !== true) ? Math.max(...rs) : null];
}));

/**
 * A rod's statline: up to three { k, label, v, pips } rows, the stats it raises most on their scales first (`pips` null
 * for a stat only it has, which ranks as a 5). The starter rod (null) shows its range, at the foot of that scale.
 */
export function rodStats(rod) {
  const top = scales(), pips = (k, r) => (top[k] ? Math.max(1, Math.min(5, Math.round(1 + (4 * Math.log(r)) / Math.log(top[k])))) : null);
  if (!rod) return [{ k: 'range', label: STAT.range.label, v: STAT.range.of(null).v, pips: pips('range', 1) }];
  return STATS.map((st, i) => ({ st, i, s: st.of(rod) }))
    .filter(({ s }) => raised(s))
    .map(({ st, i, s }) => ({ k: st.k, label: st.label, v: s.v, pips: s.r === true ? null : pips(st.k, s.r), i }))
    .sort((a, b) => (b.pips ?? 5) - (a.pips ?? 5) || a.i - b.i)
    .slice(0, MAX_STATS)
    .map(({ i, ...row }) => row);
}

/** A rod's pros and cons as short lines, most telling first, leaving out pros its statline (`shown`, stat keys) gives. */
export function rodTraits(rod, shown = rodStats(rod).map((s) => s.k)) {
  const pro = [], con = [], has = new Set(shown);
  if (!rod) return { pro, con };
  const { cast: C, bite: B, fight: F, ambush: A, streak: S, tackle: T } = rod;
  const add = (k, line) => { if (!has.has(k)) pro.push(line); };
  if (rod.scrap) add('treasure', 'Treasure ' + times(rod.scrap.treasure / TREASURE_ODDS) + ' as likely');
  if (rod.twin) add('pairs', Math.round(rod.twin.p * 100) + '% of fish come in pairs');
  if (rod.deep) add('size', 'Fish up to ' + Math.round((rod.deep.over - 1) * 100) + '% over record size');
  if (rod.deep) add('deep', 'Deep-water fish without a perfect cast');
  if (rod.deep && !rod.deep.tiers[0] && !rod.deep.tiers[1]) pro.push('No fish below Rare');
  if (F?.rise < 1) add('line', 'Line takes ' + times(1 / F.rise) + ' the strain');
  if (A) pro.push(Math.round((1 - (A.epic ?? AMBUSH.epic)) * 100) + '% of ambushers are Legendary');
  if (rod.legend > 1) add('legend', 'Legendaries bite ' + times(rod.legend) + ' as often');
  if (rod.deep?.tiers?.[4] > 1) add('legend', 'Legendaries bite ' + times(rod.deep.tiers[4]) + ' as often offshore');
  if (rod.id === FABLED_ODDS.rod) pro.push('Line never snaps on a strike');
  else if (lineOf(rod) > 1) pro.push('Line frays ' + pct(1 / lineOf(rod)) + ' slower');
  if (has.has('range')) pro.push(rangeOf(rangeFar(rod)) > rangeOf(LINE.far) ? 'Casts further out catch rarer, bigger fish with less junk' : 'Reaches far frenzies and breaches');
  else if (C?.far) pro.push('Perfect casts fly ' + C.far + ' m');
  else if (rod.reach > 1) pro.push('Casts ' + times(rod.reach) + ' as far');
  if (C && C.junk === 0) pro.push('No junk on a perfect cast');
  if (C?.size > 1) add('size', 'Bigger fish on a perfect cast');
  if (B?.wait < 1) add('bite', 'Bites ' + pct(B.wait) + ' sooner');
  if (rod.deep?.bite < 1) add('bite', 'Bites ' + pct(rod.deep.bite) + ' sooner in the deep sea');
  if (B?.win > 1) add('window', 'Hook window ' + pct(B.win) + ' longer');
  if (rod.fast) pro.push('Quick hooks start the fight ahead');
  if (F?.red) pro.push('Holding in the red lands fish faster', 'Near-snaps keep the grade');
  if (S?.base > SHINY_ODDS) add('shiny', 'Shinies ' + times(S.base / SHINY_ODDS) + ' as likely');
  if (S) pro.push(S.peak ? 'Streaks of ' + S.from + '+ lift shiny Legendaries, steeply at ' + (S.max - S.peak.length + 1) + '+' : S.legend ? 'Streaks of ' + S.from + '+ lift shiny Legendaries most' : 'Shiny odds climb on a streak of ' + S.from + '+');
  if (T?.beat) pro.push('An even retrieve adds to the streak');
  if (T?.rip) pro.push('Rips free of snags');
  if (rod.par < LINE.par) pro.push('Lands fish faster');
  if (rod.sea?.band) pro.push('Reaches ' + DEPTH.m[rod.sea.band] + ' m in the deep sea');
  if (rod.scrap) con.push('Catches no fish');
  if (rod.sea === false) con.push('No use in the deep sea');
  if (rod.deep) con.push('Boat only, ' + rod.deep.off + ' m+ offshore');
  else if (rod.salt) con.push('Sea only');
  if (paceOf(rod, 4) < 1) con.push((Array.isArray(F.pace) ? 'Legendary fights last ' : 'Fights last ') + times(1 / paceOf(rod, 4)) + ' as long');
  if (rod.reach < 1) con.push('Casts ' + pct(rod.reach) + ' shorter');
  if (B?.wait > 1) con.push('Bites ' + pct(B.wait) + ' slower');
  if (C?.speed > 1) con.push('Power bar ' + times(C.speed) + ' faster');
  if (C?.miss < 1) con.push('Slow wind-in on a missed cast');
  if (B?.win < 1) con.push('Hook window ' + pct(B.win) + ' shorter');
  if (rod.strict === 'nibble') con.push('Striking a nibble ends the streak');
  if (rod.strict === 'any') con.push('Any bad hook ends the streak');
  if (F?.bar < 1) con.push('Catch bar ' + pct(F.bar) + ' smaller');
  if (F?.loss > 1) con.push('Fish slip ' + pct(F.loss) + ' faster');
  if (A?.small > 1) con.push('Common fish run small');
  if (A?.tension) con.push('Ambushers hit the line hard');
  if (T?.snag) con.push('Catches on rock');
  if (T?.sit) con.push('Snags if left still');
  if (T?.drop) con.push('Fish take it only on the drop');
  return { pro: pro.slice(0, 3), con: con.slice(0, 3) };
}
