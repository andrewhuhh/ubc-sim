export function rand(n) {
  const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}

export function shuffle(a, r = rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = r(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const deck = (n = 1) => Array.from({ length: 52 * n }, (_, i) => i % 52);
export const rankOf = (c) => c >> 2;
export const suitOf = (c) => c & 3;
export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const card = (rank, suit) => rank * 4 + suit;
export const label = (c) => RANKS[rankOf(c)] + SUITS[suitOf(c)];
export const isRed = (c) => suitOf(c) === 1 || suitOf(c) === 2;

export class Shoe {
  constructor(decks = 6, r = rand) {
    this.decks = decks;
    this.r = r;
    this.fill();
  }

  fill() {
    this.cards = shuffle(deck(this.decks), this.r);
    this.cut = Math.floor(this.cards.length * 0.25);
  }

  draw() {
    if (!this.cards.length) this.fill();
    return this.cards.pop();
  }

  get due() {
    return this.cards.length < this.cut;
  }
}

export const bjValue = (c) => (rankOf(c) === 12 ? 11 : Math.min(10, rankOf(c) + 2));

export function bjTotal(cards) {
  let total = 0, aces = 0;
  for (const c of cards) {
    total += bjValue(c);
    if (rankOf(c) === 12) aces++;
  }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards) => cards.length === 2 && bjTotal(cards).total === 21;
export const dealerHits = (cards) => bjTotal(cards).total < 17;

export function bjSettle(hand, dealer) {
  const p = bjTotal(hand.cards).total, d = bjTotal(dealer).total, bet = hand.bet;
  const pbj = !hand.split && isBlackjack(hand.cards), dbj = isBlackjack(dealer);
  if (pbj && dbj) return { pay: bet, result: 'push' };
  if (pbj) return { pay: bet + bet * 1.5, result: 'blackjack' };
  if (dbj) return { pay: 0, result: 'lose' };
  if (p > 21) return { pay: 0, result: 'bust' };
  if (d > 21 || p > d) return { pay: bet * 2, result: 'win' };
  if (p === d) return { pay: bet, result: 'push' };
  return { pay: 0, result: 'lose' };
}

export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n) => (n === 0 ? 'green' : REDS.has(n) ? 'red' : 'black');

export const ROULETTE_BETS = {
  red: ['Red', (n) => colorOf(n) === 'red'], black: ['Black', (n) => colorOf(n) === 'black'],
  odd: ['Odd', (n) => n > 0 && n % 2 === 1], even: ['Even', (n) => n > 0 && n % 2 === 0],
  low: ['1–18', (n) => n >= 1 && n <= 18], high: ['19–36', (n) => n >= 19],
  d1: ['1st 12', (n) => n >= 1 && n <= 12], d2: ['2nd 12', (n) => n >= 13 && n <= 24], d3: ['3rd 12', (n) => n >= 25],
  c1: ['Column 1', (n) => n > 0 && n % 3 === 1], c2: ['Column 2', (n) => n > 0 && n % 3 === 2], c3: ['Column 3', (n) => n > 0 && n % 3 === 0],
};

export const rouletteOdds = (bet) => (/^n\d+$/.test(bet) ? 35 : /^[dc][123]$/.test(bet) ? 2 : ROULETTE_BETS[bet] ? 1 : 0);
export const rouletteWins = (bet, n) => (/^n\d+$/.test(bet) ? Number(bet.slice(1)) === n : !!ROULETTE_BETS[bet]?.[1](n));

export function rouletteReturn(bets, n) {
  let pay = 0;
  for (const [bet, amt] of Object.entries(bets)) if (rouletteWins(bet, n)) pay += amt * (rouletteOdds(bet) + 1);
  return pay;
}

export function chuckReturn(bets, dice) {
  let pay = 0;
  for (const [face, amt] of Object.entries(bets)) {
    const k = dice.filter((d) => d === Number(face)).length;
    if (k) pay += amt * (k + 1);
  }
  return pay;
}

/** Big Six: what each symbol pays to one, and the 54 slots of the wheel clockwise from the joker (24 $1, 15 $2, 7 $5, 4 $10, 2 $20, a joker and a logo). */
export const BIG_SIX_ODDS = { 1: 1, 2: 2, 5: 5, 10: 10, 20: 20, joker: 40, logo: 40 };
export const BIG_SIX = ['joker', 1, 2, 1, 5, 1, 2, 1, 10, 1, 2, 1, 5, 1, 2, 1, 20, 1, 2, 1, 5, 1, 2, 5, 10, 1, 2, 'logo', 1, 2, 1, 5, 1, 2, 1, 10, 1, 2, 1, 5, 1, 2, 1, 20, 1, 2, 1, 5, 2, 1, 2, 10, 1, 2].map(String);

/** What the wheel landing on slot i returns on { symbol: cents }: the stake back plus its odds on the winning symbol. */
export function bigSixReturn(bets, i) {
  const s = BIG_SIX[i], amt = bets[s];
  return amt ? amt * (BIG_SIX_ODDS[s] + 1) : 0;
}
