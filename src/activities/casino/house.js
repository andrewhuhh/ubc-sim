// The house side of the casino tables: minimums, bet checks, the draw and the payout. Only the server runs the
// games (server/casino.js deals roulette, dice, Big Six and blackjack), so the browser never decides an outcome;
// the tables import the minimums from here. There are no table maximums: a bet only has to be covered by the wallet.
// Pure apart from crypto randomness.
import { ROULETTE_BETS, BIG_SIX_ODDS } from './rules.js';

/** Each game's reveal: how long (ms) after the outcome reaches the table its animation has landed at the latest. The client's reveal gate and the server's room news both wait for it. */
export const ROULETTE = { min: 50, reveal: 5500 };
export const DICE = { min: 50, reveal: 2500 };
export const BIG6 = { min: 50, reveal: 8000 };
/** Blackjack (server/blackjack.js): 4 seats, a 4-deck shoe cut at 75%, and the round's timings in ms. */
export const BJ = { min: 100, seats: 4, decks: 4, cut: 52, bet: 10000, rush: 2000, turn: 15000, rest: 4000, card: 350 };
/** Hold'em at the Casino DO (server/poker.js): blinds, the smallest buy-in, the turn clock, the pause after a hand and before the first, and the showdown's reveal (the pot award). */
export const POKER = { sb: 25, bb: 50, buyMin: 500, turn: 20000, pause: 4500, start: 1500, reveal: 2000 };
/** Liar's dice at the Casino DO (server/liars.js): the smallest stake, the turn clock, how long a reveal and a finished game show, and the wait before a game starts (cut to rush when all six seats fill). */
export const LIARS = { min: 500, turn: 20000, reveal: 5000, pause: 6000, start: 8000, rush: 2000 };

/**
 * What the player can still stake: the wallet the client sees less the stakes the server hasn't confirmed yet. The
 * server takes a stake from the wallet when it accepts it, so confirmed stakes are already out of cents and must not
 * come off again. Each unconfirmed stake is cents or a { spot: cents } map (in flight, or still queued on the client).
 */
export const spendable = (cents, unconfirmed = []) => unconfirmed.reduce((left, b) => left - (typeof b === 'number' ? b : Object.values(b).reduce((a, v) => a + v, 0)), cents);

/** What the rail's UBCcard shows: spendable, held back to the wallet's held balance, and never below $0. Affordability checks keep the unclamped spendable. */
export const cardShown = (held, left) => Math.max(0, Math.min(held ?? Infinity, left));

export const rouletteSpot = (k) => /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || Object.hasOwn(ROULETTE_BETS, k);
export const diceFace = (k) => /^[1-6]$/.test(k);
export const bigSixSpot = (k) => Object.hasOwn(BIG_SIX_ODDS, k);

/** Bets as { spot: cents } on spots ok() accepts, in whole positive cents, with their total; null when any is bad. */
export function cleanBets(bets, ok) {
  if (!bets || typeof bets !== 'object' || Array.isArray(bets)) return null;
  const out = {};
  let total = 0;
  for (const [k, v] of Object.entries(bets)) {
    if (!ok(k) || !Number.isSafeInteger(v) || v < 1) return null;
    out[k] = v;
    total += v;
  }
  return { bets: out, total };
}
