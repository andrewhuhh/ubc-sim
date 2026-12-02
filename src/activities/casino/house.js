// The house side of the casino tables: minimums, bet checks, the draw and the payout. Only the server runs the
// games (economy/actions.js hands it the roulette, dice and bj acts), so the browser never decides an outcome;
// the tables import the minimums from here. There are no table maximums: a bet only has to be covered by the wallet.
// Pure apart from crypto randomness.
import { WHEEL, ROULETTE_BETS, rouletteReturn, chuckReturn, bjTotal, bjValue, isBlackjack, dealerHits, bjSettle, rankOf, deck, shuffle, rand } from './rules.js';

export const ROULETTE = { min: 50 };
export const DICE = { min: 50 };
export const BJ = { min: 100, decks: 6, cut: 78 };
export const POKER = { sb: 25, bb: 50, buyMin: 500 };

const rouletteSpot = (k) => /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || Object.hasOwn(ROULETTE_BETS, k);
const diceFace = (k) => /^[1-6]$/.test(k);

function cleanBets(bets, ok) {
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

/** One roulette spin: stakes the bets and draws the pocket. Returns { stake, pay, out: { n, pay } } or { err }. */
export function spin(bets, cents, r = rand) {
  const b = cleanBets(bets, rouletteSpot);
  if (!b || b.total < ROULETTE.min) return { err: 'bad_bet' };
  if (b.total > cents) return { err: 'funds' };
  const n = WHEEL[r(37)];
  const pay = rouletteReturn(b.bets, n);
  return { stake: b.total, pay, out: { n, pay } };
}

/** One chuck-a-luck roll: stakes the bets on faces and throws three dice. */
export function roll(bets, cents, r = rand) {
  const b = cleanBets(bets, diceFace);
  if (!b || b.total < DICE.min) return { err: 'bad_bet' };
  if (b.total > cents) return { err: 'funds' };
  const dice = [r(6) + 1, r(6) + 1, r(6) + 1];
  const pay = chuckReturn(b.bets, dice);
  return { stake: b.total, pay, out: { dice, pay } };
}

/** What the player may see of a blackjack table: the dealer's hole card stays hidden while the hand is in play. */
export function bjView(st) {
  return {
    phase: st.phase || 'bet',
    hands: (st.hands || []).map((h) => ({ cards: h.cards, bet: h.bet, ...(h.res ? { res: h.res } : {}) })),
    cur: st.cur || 0,
    dealer: st.phase === 'play' ? (st.dealer || []).slice(0, 1) : st.dealer || [],
    shoe: (st.shoe || []).length,
    due: (st.shoe || []).length < BJ.cut,
  };
}

/**
 * One blackjack move on a player's table st (kept by the server, changed in place): { op: 'look' | 'deal' |
 * 'hit' | 'stand' | 'double' | 'split', bet }. The dealer plays out and the hand settles as soon as every hand
 * is done. Returns { stake, pay, out } where out is bjView, or { err } with the table untouched.
 */
export function blackjack(st, a, cents, r = rand) {
  const draw = () => {
    if (!st.shoe?.length) st.shoe = shuffle(deck(BJ.decks), r);
    return st.shoe.pop();
  };
  const view = (extra) => ({ ...bjView(st), ...extra });
  if (a.op === 'look') return { stake: 0, pay: 0, out: view() };
  if (a.op === 'deal') {
    if (st.phase === 'play') return { err: 'in_hand', out: view() };
    const bet = a.bet;
    if (!Number.isSafeInteger(bet) || bet < BJ.min) return { err: 'bad_bet' };
    if (bet > cents) return { err: 'funds' };
    const shuffled = !st.shoe || st.shoe.length < BJ.cut;
    if (shuffled) st.shoe = shuffle(deck(BJ.decks), r);
    st.hands = [{ cards: [], bet }];
    st.dealer = [];
    for (let k = 0; k < 2; k++) { st.hands[0].cards.push(draw()); st.dealer.push(draw()); }
    st.cur = 0;
    st.phase = 'play';
    const peek = bjValue(st.dealer[0]) >= 10;
    const pay = isBlackjack(st.hands[0].cards) || (peek && isBlackjack(st.dealer)) ? settle(st) : 0;
    return { stake: bet, pay, out: view({ shuffled, peek }) };
  }
  if (!['hit', 'stand', 'double', 'split'].includes(a.op)) return { err: 'bad_action' };
  if (st.phase !== 'play') return { err: 'no_hand' };
  const h = st.hands[st.cur];
  let stake = 0;
  if (a.op === 'hit') {
    h.cards.push(draw());
    if (bjTotal(h.cards).total >= 21) h.done = true;
  } else if (a.op === 'stand') h.done = true;
  else if (a.op === 'double') {
    if (h.cards.length !== 2) return { err: 'not_allowed' };
    if (h.bet > cents) return { err: 'funds' };
    stake = h.bet;
    h.bet *= 2;
    h.cards.push(draw());
    h.done = true;
  } else {
    if (st.hands.length !== 1 || h.cards.length !== 2 || bjValue(h.cards[0]) !== bjValue(h.cards[1])) return { err: 'not_allowed' };
    if (h.bet > cents) return { err: 'funds' };
    stake = h.bet;
    const aces = rankOf(h.cards[0]) === 12;
    st.hands = h.cards.map((c) => ({ cards: [c, draw()], bet: h.bet, split: true, done: aces }));
    st.cur = 0;
    if (bjTotal(st.hands[0].cards).total === 21) st.hands[0].done = true;
  }
  let pay = 0;
  while (st.hands[st.cur].done) {
    const i = st.hands.findIndex((x) => !x.done);
    if (i < 0) {
      if (!st.hands.every((x) => bjTotal(x.cards).total > 21)) while (dealerHits(st.dealer)) st.dealer.push(draw());
      pay = settle(st);
      break;
    }
    st.cur = i;
    if (bjTotal(st.hands[i].cards).total === 21) st.hands[i].done = true;
  }
  return { stake, pay, out: view() };
}

function settle(st) {
  let pay = 0;
  for (const h of st.hands) {
    const s = bjSettle(h, st.dealer);
    h.res = s.result;
    pay += Math.floor(s.pay);
  }
  st.phase = 'done';
  st.cur = 0;
  return pay;
}
