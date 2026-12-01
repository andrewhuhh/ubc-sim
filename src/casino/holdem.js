import { rand, shuffle, deck, rankOf, suitOf } from './rules.js';

export const SEATS = 6;
export const HANDS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

export function eval5(cs) {
  const r = cs.map(rankOf).sort((a, b) => b - a);
  const flush = cs.every((c) => suitOf(c) === suitOf(cs[0]));
  const n = new Map();
  for (const x of r) n.set(x, (n.get(x) || 0) + 1);
  const g = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let top = -1;
  if (g.length === 5) top = r[0] - r[4] === 4 ? r[0] : r[0] === 12 && r[1] === 3 ? 3 : -1;
  const [a, b] = [g[0][1], g[1]?.[1]];
  const cat = top >= 0 && flush ? 8 : a === 4 ? 7 : a === 3 && b === 2 ? 6 : flush ? 5 : top >= 0 ? 4 : a === 3 ? 3 : a === 2 && b === 2 ? 2 : a === 2 ? 1 : 0;
  const ks = top >= 0 && (cat === 8 || cat === 4) ? [top] : g.flatMap(([k, v]) => Array(v).fill(k));
  while (ks.length < 5) ks.push(0);
  return ks.reduce((s, k) => s * 16 + k, cat);
}

export const category = (score) => Math.floor(score / 16 ** 5);

export function best(cards) {
  let top = -1, hand = null;
  const pick = (start, acc) => {
    if (acc.length === 5) {
      const s = eval5(acc);
      if (s > top) { top = s; hand = acc.slice(); }
      return;
    }
    for (let i = start; i <= cards.length - (5 - acc.length); i++) pick(i + 1, [...acc, cards[i]]);
  };
  pick(0, []);
  const cat = category(top);
  return { score: top, cards: hand, cat, name: cat === 8 && rankOf(hand.reduce((m, c) => (rankOf(c) > rankOf(m) ? c : m))) === 12 && hand.some((c) => rankOf(c) === 11) ? 'Royal flush' : HANDS[cat] };
}

export const inHand = (s) => !!s && s.cards.length === 2 && !s.folded;
export const canAct = (s) => inHand(s) && !s.allin;

export function table(sb = 25, bb = 50) {
  return { sb, bb, seats: Array(SEATS).fill(null), button: -1, hand: 0, phase: 'idle', board: [], deck: [], bet: 0, min: bb, turn: -1, result: null, last: null };
}

export function sit(t, i, p) {
  t.seats[i] = { id: p.id, name: p.name, bot: !!p.bot, stack: p.stack, start: p.stack, bet: 0, total: 0, cards: [], folded: false, allin: false, acted: false, show: false, gone: false };
  return t.seats[i];
}

export function next(t, from, ok) {
  for (let k = 1; k <= SEATS; k++) {
    const i = (((from + k) % SEATS) + SEATS) % SEATS;
    if (ok(t.seats[i], i)) return i;
  }
  return -1;
}

function pay(s, amt) {
  const a = Math.max(0, Math.min(amt, s.stack));
  s.stack -= a;
  s.bet += a;
  s.total += a;
  if (!s.stack) s.allin = true;
  return a;
}

export function deal(t, r = rand) {
  for (const s of t.seats) if (s) Object.assign(s, { start: s.stack, bet: 0, total: 0, cards: [], folded: false, allin: false, acted: false, show: false });
  const ready = (s) => !!s && !s.gone && s.stack > 0;
  if (t.seats.filter(ready).length < 2) { t.phase = 'idle'; return false; }
  t.hand++;
  t.button = next(t, t.button, ready);
  t.deck = shuffle(deck(), r);
  t.board = [];
  t.result = null;
  t.last = null;
  t.phase = 'preflop';
  for (const s of t.seats) if (ready(s)) s.cards = [t.deck.pop(), t.deck.pop()];
  const heads = t.seats.filter(ready).length === 2;
  const sb = heads ? t.button : next(t, t.button, ready), bb = next(t, sb, ready);
  pay(t.seats[sb], t.sb);
  pay(t.seats[bb], t.bb);
  t.blinds = [sb, bb];
  t.bet = t.bb;
  t.min = t.bb;
  t.turn = -1;
  advance(t, bb);
  return true;
}

export function legal(t, i) {
  const s = t.seats[i];
  if (!s || i !== t.turn) return null;
  const call = Math.min(t.bet - s.bet, s.stack), maxTo = s.bet + s.stack;
  const others = t.seats.some((o, j) => j !== i && canAct(o));
  return { call, check: s.bet >= t.bet, raise: !s.acted && maxTo > t.bet && others, minTo: Math.min(t.bet + t.min, maxTo), maxTo };
}

export function act(t, i, a, to = 0) {
  const L = legal(t, i);
  if (!L) return false;
  const s = t.seats[i];
  if (a === 'fold') s.folded = true;
  else if (a === 'check') { if (!L.check) return false; }
  else if (a === 'call') { if (L.check) return false; pay(s, L.call); }
  else if (a === 'raise') {
    if (!L.raise) return false;
    to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(to)));
    pay(s, to - s.bet);
    if (to - t.bet >= t.min) {
      t.min = to - t.bet;
      for (const o of t.seats) if (o && o !== s) o.acted = false;
    }
    t.bet = Math.max(t.bet, to);
  } else return false;
  s.acted = true;
  t.last = { i, a, bet: s.bet };
  advance(t, i);
  return true;
}

function advance(t, from) {
  if (t.seats.filter(inHand).length === 1) return finish(t);
  const n = next(t, from, (s) => canAct(s) && (!s.acted || s.bet < t.bet));
  if (n >= 0) { t.turn = n; return; }
  street(t);
}

function street(t) {
  const bets = t.seats.map((s) => s?.bet || 0);
  const hi = Math.max(...bets), top = bets.indexOf(hi), second = Math.max(...bets.filter((_, j) => j !== top));
  if (hi > second) {
    const s = t.seats[top];
    s.stack += hi - second;
    s.total -= hi - second;
    if (s.stack) s.allin = false;
  }
  for (const s of t.seats) if (s) { s.bet = 0; s.acted = false; }
  t.bet = 0;
  t.min = t.bb;
  t.turn = -1;
  if (t.phase === 'river') return showdown(t);
  t.deck.pop();
  const [phase, n] = { preflop: ['flop', 3], flop: ['turn', 1], turn: ['river', 1] }[t.phase];
  t.phase = phase;
  for (let k = 0; k < n; k++) t.board.push(t.deck.pop());
  if (t.seats.filter(canAct).length < 2) return street(t);
  t.turn = next(t, t.button, canAct);
}

export function sidePots(seats) {
  const live = seats.map((s, i) => [s, i]).filter(([s]) => s && s.total > 0);
  const levels = [...new Set(live.filter(([s]) => inHand(s)).map(([s]) => s.total))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const L of levels) {
    const amount = live.reduce((a, [s]) => a + Math.max(0, Math.min(s.total, L) - prev), 0);
    if (amount) pots.push({ amount, elig: live.filter(([s]) => inHand(s) && s.total >= L).map(([, i]) => i) });
    prev = L;
  }
  const rest = live.reduce((a, [s]) => a + Math.max(0, s.total - prev), 0);
  if (rest && pots.length) pots[pots.length - 1].amount += rest;
  return pots;
}

export const potTotal = (t) => t.seats.reduce((a, s) => a + (s?.total || 0), 0);

function finish(t) {
  const w = t.seats.findIndex(inHand), amount = potTotal(t);
  t.seats[w].stack += amount;
  t.result = { pots: [{ amount, winners: [w], hand: '' }], show: false };
  end(t);
}

function showdown(t) {
  const order = [...Array(SEATS).keys()].map((k) => (t.button + 1 + k) % SEATS);
  const scores = t.seats.map((s) => (inHand(s) ? best([...s.cards, ...t.board]) : null));
  const pots = sidePots(t.seats).map((p) => {
    const top = Math.max(...p.elig.map((i) => scores[i].score));
    const winners = order.filter((i) => p.elig.includes(i) && scores[i].score === top);
    const share = Math.floor(p.amount / winners.length);
    let odd = p.amount - share * winners.length;
    for (const i of winners) t.seats[i].stack += share + (odd-- > 0 ? 1 : 0);
    return { amount: p.amount, winners, hand: scores[winners[0]].name };
  });
  for (const s of t.seats) if (inHand(s)) s.show = true;
  t.result = { pots, show: true };
  end(t);
}

function end(t) {
  for (const s of t.seats) if (s) { s.bet = 0; s.total = 0; if (s.stack) s.allin = false; }
  t.phase = 'done';
  t.turn = -1;
  t.bet = 0;
}

export function fold(t, i) {
  const s = t.seats[i];
  if (!inHand(s) || t.phase === 'done' || t.phase === 'idle') return;
  if (t.turn === i) return act(t, i, 'fold');
  s.folded = true;
  if (t.seats.filter(inHand).length === 1) finish(t);
  else if (!t.seats.some((o) => canAct(o) && (!o.acted || o.bet < t.bet))) street(t);
}

function preflop([a, b]) {
  const hi = Math.max(rankOf(a), rankOf(b)), lo = Math.min(rankOf(a), rankOf(b));
  if (hi === lo) return 0.55 + hi / 28;
  return ((hi + lo) / 24) * 0.55 + (suitOf(a) === suitOf(b) ? 0.06 : 0) + (hi - lo <= 2 ? 0.05 : 0) + (hi === 12 ? 0.08 : 0);
}

export function botMove(t, i, r = rand) {
  const L = legal(t, i), s = t.seats[i];
  if (!L) return null;
  const v = (t.board.length ? [0.25, 0.55, 0.7, 0.8, 0.86, 0.88, 0.95, 0.99, 1][best([...s.cards, ...t.board]).cat] : preflop(s.cards)) + r(100) / 400 - 0.12;
  const pot = potTotal(t), price = L.call / Math.max(1, pot + L.call);
  const size = Math.round((t.bet + Math.max(t.min, pot * (0.5 + r(3) * 0.25))) / 25) * 25;
  if (L.raise && (v > 0.82 || (v > 0.6 && r(5) === 0))) return ['raise', size];
  if (L.check) return ['check'];
  if (v > price + 0.25 || (L.call <= t.bb && v > 0.3)) return ['call'];
  return ['fold'];
}
