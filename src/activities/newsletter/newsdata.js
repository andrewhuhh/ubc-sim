// The newsletter's boards (server/tops.js snapshot sections) as lines a reader sees: each board's title and how its
// values read. Pure, shared by the Newsletter app (ui/phone/newsletter.js) and the bulletin board (board.js).
import { money, signed } from '../../economy/format.js';
import { BY_ID as FISH, fmtKg } from '../fishing/fishloot.js';
import { COURSES } from '../races/coursedata.js';

/**
 * Board ids in reading order, with titles. 'loss' is anonymous: a cents value and how many players are at it. 'photos'
 * is the week's picked newsletter photos ({ id, name, caption? }), shown in the app and never on the bulletin board.
 */
export const BOARDS = {
  rich: 'Richest now',
  peak: 'Richest ever',
  casino: 'Casino winners',
  loss: 'Largest loss',
  fish: 'Most fish caught',
  big: 'Biggest fish',
  small: 'Smallest fish',
  rare: 'Rarest fish',
  race: 'Race bests',
  grads: 'New grads',
  photos: 'Photos of the week',
};

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (key) => {
  const [, m, d] = String(key).split('-').map(Number);
  return MONTH[m - 1] + ' ' + d;
};

/** A week key (its start date) as the dates it covers: "Nov 30 – Dec 6". */
export function weekLabel(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 7));
  return day(key) + ' – ' + MONTH[end.getUTCMonth()] + ' ' + end.getUTCDate();
}

/** A race time in ms as m:ss.s. */
export const raceTime = (ms) => {
  const s = ms / 1000, m = Math.floor(s / 60);
  return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0');
};

export const courseName = (id) => COURSES.find((c) => c.id === id)?.name || id;
export const fishName = (id) => FISH[id]?.name || id;
export const fishTier = (id) => FISH[id]?.tier ?? 0;

/**
 * A board row's value (the loss board's section for 'loss'): its text, its tone ('pos' green, 'neg' red) and its mark
 * after the text ('nw', the net worth mark, or a kit icon for a bare count).
 */
export function valueOf(id, row) {
  if (id === 'rich' || id === 'peak') return { text: money(row.v), mark: 'nw' };
  if (id === 'casino' || id === 'loss') {
    const s = signed(id === 'loss' ? -row.c : row.v);
    return { text: s.text, tone: s.intent };
  }
  if (id === 'fish') return { text: String(row.v), mark: 'fish' };
  if (id === 'big' || id === 'small') return { text: fmtKg(row.kg) };
  if (id === 'rare') return { text: fishName(row.item) };
  return { text: '' };
}

/** The new grads board as text: up to two names, else how many. */
export const gradLine = (s) => (s.rows.length > 2 ? s.rows.length + (s.more ? '+' : '') + ' graduates' : s.rows.map((r) => r.name).join(', '));

/** Who is at the anonymous loss: "1 player", "3 players". */
export const lossWho = (s) => s.n + (s.n === 1 ? ' player' : ' players');

/** The snapshot's sections with something on them, in BOARDS order. */
export const shown = (snap) => (snap?.sections || []).filter((s) => BOARDS[s.id] && (s.id === 'loss' ? s.c > 0 : s.id === 'race' ? s.routes?.length : s.rows?.length))
  .sort((a, b) => Object.keys(BOARDS).indexOf(a.id) - Object.keys(BOARDS).indexOf(b.id));

/** The one-line headline of a snapshot for a notice or the board: its first board's leader. */
export function headline(snap) {
  const s = shown(snap).find((x) => x.rows?.length && x.id !== 'photos');
  if (!s) return '';
  if (s.id === 'grads') return BOARDS.grads + ': ' + gradLine(s);
  const names = s.rows.filter((r) => r.rank === 1).map((r) => r.name);
  return BOARDS[s.id] + ': ' + (names.length > 2 ? names.length + ' tied' : names.join(', '));
}
