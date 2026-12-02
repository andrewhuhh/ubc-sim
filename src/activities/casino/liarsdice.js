// Liar's dice: the table engine the Casino DO runs (server/liars.js) and the client reads its views with. Up to six
// players buy into a pot, each rolls five dice under a cup, and they take turns bidding how many of a face are under
// all the cups together, ones wild. A bid must raise the count, or keep it and raise the face. The next player may
// call "liar" instead: every cup lifts, and whoever was wrong (the bidder if there are fewer, else the caller) loses
// a die and starts the next round. The last player with dice takes the pot. Pure apart from crypto randomness.
import { rand } from './rules.js';

export const SEATS = 6, DICE = 5;

export const table = () => ({ phase: 'idle', game: 0, round: 0, stake: 0, pot: 0, seats: Array(SEATS).fill(null), turn: -1, bid: null, last: null, winner: -1 });

export const alive = (s) => !!s && !s.out && s.n > 0;
export const players = (t) => t.seats.flatMap((s, i) => (alive(s) ? [i] : []));
export const diceIn = (t) => t.seats.reduce((a, s) => a + (alive(s) ? s.n : 0), 0);
/** How many dice show face f, ones counting as any face. */
export const count = (dice, f) => dice.filter((d) => d === f || d === 1).length;

/** The next seat after i that still has dice. */
export function next(t, i) {
  for (let k = 1; k <= SEATS; k++) {
    const j = (i + k) % SEATS;
    if (alive(t.seats[j])) return j;
  }
  return -1;
}

/** A bid of q dice showing face f (2 to 6; ones are wild) that beats the standing bid and fits the dice in play. */
export function legalBid(t, q, f) {
  if (!Number.isSafeInteger(q) || !Number.isSafeInteger(f) || f < 2 || f > 6 || q < 1 || q > diceIn(t)) return false;
  const b = t.bid;
  return !b || q > b.q || (q === b.q && f > b.f);
}

/** The smallest legal count for face f, or 0 when there is none. */
export function minCount(t, f) {
  const b = t.bid, q = !b ? 1 : f > b.f ? b.q : b.q + 1;
  return q <= diceIn(t) ? q : 0;
}

export function sit(t, i, p) {
  t.seats[i] = { id: p.id, name: p.name, n: 0, dice: [], out: false };
  return t.seats[i];
}

function roundFrom(t, i, r) {
  t.round++;
  t.bid = null;
  t.phase = 'bid';
  for (const s of t.seats) if (alive(s)) s.dice = Array.from({ length: s.n }, () => r(6) + 1);
  t.turn = alive(t.seats[i]) ? i : next(t, i);
}

/** Starts a game with every seated player: five dice each, a random first bidder. Needs two players. */
export function start(t, r = rand) {
  const seated = t.seats.flatMap((s, i) => (s ? [i] : []));
  if (seated.length < 2) return false;
  t.game++;
  t.round = 0;
  t.last = null;
  t.winner = -1;
  for (const i of seated) Object.assign(t.seats[i], { n: DICE, out: false, dice: [] });
  roundFrom(t, seated[r(seated.length)], r);
  return true;
}

export function bid(t, i, q, f) {
  if (t.phase !== 'bid' || t.turn !== i || !legalBid(t, q, f)) return false;
  t.bid = { q, f, by: i };
  t.turn = next(t, i);
  return true;
}

/** Seat i calls the standing bid a lie: every cup lifts, and the loser gives up a die. */
export function liar(t, i) {
  if (t.phase !== 'bid' || t.turn !== i || !t.bid) return false;
  const dice = t.seats.map((s) => (alive(s) ? s.dice.slice() : null));
  const n = dice.reduce((a, d) => a + (d ? count(d, t.bid.f) : 0), 0);
  const loser = n >= t.bid.q ? i : t.bid.by;
  t.last = { round: t.round, bid: t.bid, caller: i, count: n, loser, dice };
  t.seats[loser].n--;
  t.phase = 'reveal';
  t.turn = -1;
  return true;
}

/** After the reveal: the game ends with one player left, else the loser (or the next player) opens a fresh roll. */
export function after(t, r = rand) {
  if (t.phase !== 'reveal') return false;
  if (!end(t)) roundFrom(t, t.last.loser, r);
  return true;
}

/** Seat i drops out of a game (left or timed out while away): its dice are gone and the round is rolled again. */
export function out(t, i, r = rand) {
  const s = t.seats[i];
  if (!s || s.out) return false;
  const turn = t.turn;
  Object.assign(s, { out: true, n: 0, dice: [] });
  if (t.phase !== 'bid' || end(t)) return true;
  roundFrom(t, turn === i ? next(t, i) : turn, r);
  return true;
}

function end(t) {
  const left = players(t);
  if (left.length > 1) return false;
  t.phase = 'done';
  t.turn = -1;
  t.bid = null;
  t.winner = left[0] ?? -1;
  return true;
}
