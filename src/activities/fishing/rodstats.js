// What each rod is good and bad at, for the rod card (rodcard.js): four 1-5 bars and short pros and cons, all worked
// out from its roddata.js fields so a new rod's card follows its numbers. The starter rod (null) scores 2 on every bar
// but Legendaries.
import { AMBUSH, TREASURE_ODDS, SHINY_ODDS } from './fishloot.js';
import { FABLED_ODDS } from './fableddata.js';
import { lineOf } from './fabled.js';
import { LINE } from '../../economy/actions.js';
import { MAP, LEVEL_MAX } from './beatmap.js';

const pips = (v) => Math.max(1, Math.min(5, Math.round(v)));
const pct = (m) => Math.round(Math.abs(1 - m) * 100) + '%';
const times = (m) => (Math.round(m * 10) / 10).toString().replace(/\.0$/, '') + '×';

/** A rod's four bars: how far it casts, how soon fish bite, how easy its fights are, and how often a Legendary ambushes or bites (a beatmap rod's at an S). */
export function rodBars(rod) {
  const d = (rod?.cast?.far ?? LINE.far) * (rod?.reach ?? 1);
  const f = rod?.fight, ease = ((f?.bar ?? 1) / (f?.loss ?? 1)) * (f?.red ? f.gain : 1) * (f?.pace ?? 1) / Math.sqrt(f?.rise ?? 1);
  return [
    ['Range', pips(2 + (d - LINE.far) / 12)],
    ['Bites', pips(rod?.tackle?.map ? 2 : 2 + (1 - (rod?.bite?.wait ?? 1)) * 5)],
    ['Fight', pips(2 + (ease - 1) * 5)],
    ['Legendaries', pips(1 + Math.log2((rod?.ambush?.p ?? AMBUSH.p) / AMBUSH.p) + Math.log2(rod?.legend ?? 1) + (rod?.tackle?.map ? Math.log2(MAP.lift[2][LEVEL_MAX]) : 0))],
  ];
}

/** A rod's pros and cons as short lines, most telling first. */
export function rodTraits(rod) {
  const pro = [], con = [];
  if (!rod) return { pro, con };
  const { cast: C, bite: B, fight: F, ambush: A, streak: S, tackle: T } = rod;
  if (rod.scrap) pro.push('Treasure ' + times(rod.scrap.treasure / TREASURE_ODDS) + ' as likely');
  if (rod.twin) pro.push(Math.round(rod.twin.p * 100) + '% of fish come in pairs');
  if (rod.deep) pro.push('Fish up to ' + Math.round((rod.deep.over - 1) * 100) + '% over record size', 'Deep-water fish without a perfect cast');
  if (F?.rise < 1) pro.push('Line takes ' + times(1 / F.rise) + ' the strain');
  if (A) pro.push('Ambushes ' + times(A.p / AMBUSH.p) + ' as likely, ' + Math.round((1 - (A.epic ?? AMBUSH.epic)) * 100) + '% Legendary');
  if (rod.legend > 1) pro.push('Legendaries bite ' + times(rod.legend) + ' as often');
  if (rod.id === FABLED_ODDS.rod) pro.push('Holds a Fabled the whole fight');
  else if (lineOf(rod) > 1) pro.push('Frays ' + pct(1 / lineOf(rod)) + ' slower on a Fabled');
  if (C?.far) pro.push('Perfect casts fly ' + C.far + ' m');
  if (rod.reach > 1) pro.push('Casts ' + times(rod.reach) + ' as far');
  if (C && C.junk === 0) pro.push('No junk on a perfect cast');
  if (C?.size > 1) pro.push('Bigger fish on a perfect cast');
  if (T?.map) pro.push('A clean beatmap draws rarer fish');
  else if (B?.wait < 1) pro.push('Bites ' + pct(B.wait) + ' sooner');
  if (B?.win > 1) pro.push('Hook window ' + pct(B.win) + ' longer');
  if (rod.fast) pro.push('Quick hooks start the fight ahead');
  if (F?.red) pro.push('Holding in the red lands fish faster', 'Near-snaps keep the grade');
  if (S?.base > SHINY_ODDS) pro.push('Shinies ' + times(S.base / SHINY_ODDS) + ' as likely');
  if (S) pro.push(S.peak ? 'Streaks of ' + S.from + '+ lift shiny Legendaries, steeply at ' + (S.max - S.peak.length + 1) + '+' : S.legend ? 'Streaks of ' + S.from + '+ lift shiny Legendaries most' : 'Shiny odds climb on a streak of ' + S.from + '+');
  if (T?.beat) pro.push('An even retrieve adds to the streak');
  if (T?.rip) pro.push('Rips free of snags');
  if (rod.par < LINE.par) pro.push('Lands fish faster');
  if (T?.map) con.push('Nothing bites until the beatmap ends');
  if (rod.scrap) con.push('Catches no fish');
  if (rod.deep) con.push('Boat only, ' + rod.deep.off + ' m+ offshore');
  else if (rod.salt) con.push('Sea only');
  if (F?.pace < 1) con.push('Fights last ' + times(1 / F.pace) + ' as long');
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
