// What each rod is good and bad at, for the rod card (rodcard.js): four 1-5 bars and short pros and cons, all worked
// out from its roddata.js fields so a new rod's card follows its numbers. The starter rod (null) scores 2 on every bar
// but Legendaries.
import { AMBUSH } from './fishloot.js';
import { LINE } from '../../economy/actions.js';

const pips = (v) => Math.max(1, Math.min(5, Math.round(v)));
const pct = (m) => Math.round(Math.abs(1 - m) * 100) + '%';
const times = (m) => (Math.round(m * 10) / 10).toString().replace(/\.0$/, '') + '×';

/** A rod's four bars: how far it casts, how soon fish bite, how easy its fights are, and how often a Legendary ambushes. */
export function rodBars(rod) {
  const d = (rod?.cast?.far ?? LINE.far) * (rod?.reach ?? 1);
  const f = rod?.fight, ease = ((f?.bar ?? 1) / (f?.loss ?? 1)) * (f?.red ? f.gain : 1) * (rod?.line ?? 1);
  return [
    ['Range', pips(2 + (d - LINE.far) / 12)],
    ['Bites', pips(2 + (1 - (rod?.bite?.wait ?? 1)) * 5)],
    ['Fight', pips(2 + (ease - 1) * 5)],
    ['Legendaries', pips(1 + Math.log2((rod?.ambush?.p ?? AMBUSH.p) / AMBUSH.p))],
  ];
}

/** A rod's pros and cons as short lines, most telling first. */
export function rodTraits(rod) {
  const pro = [], con = [];
  if (!rod) return { pro, con };
  const { cast: C, bite: B, fight: F, ambush: A, streak: S, tackle: T } = rod;
  if (A) pro.push('Legendary ambush ' + times(A.p / AMBUSH.p) + ' as likely');
  if (C?.far) pro.push('Perfect casts fly ' + C.far + ' m');
  if (rod.reach > 1) pro.push('Casts ' + times(rod.reach) + ' as far');
  if (C && C.junk === 0) pro.push('No junk on a perfect cast');
  if (C?.size > 1) pro.push('Bigger fish on a perfect cast');
  if (B?.wait < 1) pro.push('Bites ' + pct(B.wait) + ' sooner');
  if (rod.fast) pro.push('Quick hooks start the fight ahead');
  if (F?.red) pro.push('Holding in the red lands fish faster', 'Near-snaps keep the grade');
  if (S) pro.push('Shiny odds climb on a streak of ' + S.from + '+');
  if (T?.beat) pro.push('An even retrieve adds to the streak');
  if (T?.rip) pro.push('Rips free of snags');
  if (rod.par < LINE.par) pro.push('Lands fish faster');
  if (rod.salt) con.push('Sea only');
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
